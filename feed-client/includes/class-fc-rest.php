<?php
/**
 * API utilisée par la page : lecture du feed, cases, visuels, validations, réglages, import.
 * Toutes les écritures passent en POST (certains hébergements bloquent PUT/PATCH/DELETE).
 * Chaque écriture renvoie le nouveau numéro de version du feed.
 */

defined( 'ABSPATH' ) || exit;

class FC_REST {

	const NS        = 'feed-client/v1';
	const MAX_BYTES = 15728640; // 15 Mo : les visuels sont déjà réduits dans le navigateur avant l'envoi.

	public static function init() {
		add_action( 'rest_api_init', array( __CLASS__, 'routes' ) );
	}

	public static function routes() {
		$r = function ( $path, $method, $cb ) {
			register_rest_route(
				self::NS,
				$path,
				array(
					'methods'             => $method,
					'callback'            => array( __CLASS__, $cb ),
					'permission_callback' => 'is_user_logged_in',
				)
			);
		};
		$r( '/feeds/(?P<feed>\d+)', 'GET', 'get_state' );
		$r( '/feeds/(?P<feed>\d+)/tiles', 'POST', 'create_tile' );
		$r( '/feeds/(?P<feed>\d+)/settings', 'POST', 'save_settings' );
		$r( '/feeds/(?P<feed>\d+)/delete-month', 'POST', 'delete_month' );
		$r( '/feeds/(?P<feed>\d+)/import', 'POST', 'import_tile' );
		$r( '/tiles/(?P<tile>\d+)', 'POST', 'update_tile' );
		$r( '/tiles/(?P<tile>\d+)/delete', 'POST', 'delete_tile' );
		$r( '/tiles/(?P<tile>\d+)/media', 'POST', 'upload_media' );
		$r( '/tiles/(?P<tile>\d+)/review', 'POST', 'save_review' );
	}

	/* ---------- droits ---------- */

	/** Ce que l'utilisateur connecté peut faire sur un feed. */
	public static function ctx( $feed_id ) {
		$feed = FC_DB::feed( (int) $feed_id );
		if ( ! $feed ) {
			return new WP_Error( 'fc_not_found', "Ce feed n'existe plus.", array( 'status' => 404 ) );
		}
		$uid    = get_current_user_id();
		$manage = current_user_can( 'fc_manage' );
		if ( ! $manage && ! FC_DB::has_access( $feed->id, $uid ) ) {
			return new WP_Error( 'fc_forbidden', "Tu n'as pas accès à ce feed.", array( 'status' => 403 ) );
		}
		return array(
			'feed'    => $feed,
			'uid'     => $uid,
			'manage'  => $manage,
			'arrange' => $manage || ! empty( $feed->settings['clientArrange'] ),
		);
	}

	private static function tile_ctx( $tile_id ) {
		$tile = FC_DB::tile( (int) $tile_id );
		if ( ! $tile ) {
			return new WP_Error( 'fc_not_found', 'Cette case a été supprimée entre-temps.', array( 'status' => 404 ) );
		}
		$c = self::ctx( (int) $tile->feed_id );
		if ( is_wp_error( $c ) ) {
			return $c;
		}
		$c['tile'] = $tile;
		return $c;
	}

	private static function deny() {
		return new WP_Error( 'fc_forbidden', 'Ton accès ne permet pas cette action.', array( 'status' => 403 ) );
	}

	private static function params( WP_REST_Request $req ) {
		$p = $req->get_json_params();
		return is_array( $p ) ? $p : $req->get_body_params();
	}

	/* ---------- nettoyage des données reçues ---------- */

	public static function clean_date( $v ) {
		$v = (string) $v;
		if ( ! preg_match( '/^(\d{4})-(\d{2})-(\d{2})$/', $v, $m ) || ! checkdate( (int) $m[2], (int) $m[3], (int) $m[1] ) ) {
			return null;
		}
		return $v;
	}

	public static function clean_subject( $v ) {
		$v = trim( sanitize_text_field( (string) $v ) );
		return '' === $v ? null : mb_substr( $v, 0, FC_DB::MAX_SUBJECT );
	}

	public static function clean_folder( $v ) {
		$v = trim( (string) $v );
		if ( '' === $v || ! preg_match( '#^https?://#i', $v ) ) {
			return null;
		}
		$v = esc_url_raw( $v, array( 'http', 'https' ) );
		return '' === $v ? null : $v;
	}

	public static function clean_format( $v ) {
		return in_array( $v, array( 'carousel', 'single', 'reel' ), true ) ? $v : null;
	}

	public static function clean_pos( $v ) {
		$v = (float) $v;
		return is_finite( $v ) ? $v : 0.0;
	}

	public static function clean_months( $list ) {
		$out = array();
		foreach ( (array) $list as $m ) {
			if ( is_string( $m ) && preg_match( '/^\d{4}-(0[1-9]|1[0-2])$/', $m ) ) {
				$out[] = $m;
			}
		}
		$out = array_values( array_unique( $out ) );
		sort( $out );
		return array_slice( $out, 0, 240 );
	}

	/** Champs d'une case modifiables : l'administration change tout, le client seulement la position (s'il a le droit de réorganiser). */
	private static function tile_fields( $p, $manage ) {
		$f = array();
		if ( array_key_exists( 'pos', $p ) ) {
			$f['pos'] = self::clean_pos( $p['pos'] );
		}
		if ( ! $manage ) {
			return $f;
		}
		if ( array_key_exists( 'date', $p ) && self::clean_date( $p['date'] ) ) {
			$f['pdate'] = self::clean_date( $p['date'] );
		}
		if ( array_key_exists( 'subject', $p ) && null !== self::clean_subject( $p['subject'] ) ) {
			$f['subject'] = self::clean_subject( $p['subject'] );
		}
		if ( array_key_exists( 'kind', $p ) ) {
			$f['kind'] = 'client' === $p['kind'] ? 'client' : 'feed';
		}
		if ( array_key_exists( 'format', $p ) ) {
			$f['fmt'] = self::clean_format( $p['format'] );
		}
		if ( array_key_exists( 'folder', $p ) ) {
			$f['folder'] = self::clean_folder( $p['folder'] );
		}
		return $f;
	}

	/* ---------- lecture ---------- */

	public static function get_state( WP_REST_Request $req ) {
		$c = self::ctx( $req['feed'] );
		if ( is_wp_error( $c ) ) {
			return $c;
		}
		$since = (int) $req->get_param( 'since' );
		if ( $since && $since === (int) $c['feed']->version ) {
			return array(
				'changed' => false,
				'version' => (int) $c['feed']->version,
			);
		}
		return array_merge( array( 'changed' => true ), FC_DB::state( $c['feed'] ) );
	}

	/* ---------- cases ---------- */

	public static function create_tile( WP_REST_Request $req ) {
		$c = self::ctx( $req['feed'] );
		if ( is_wp_error( $c ) ) {
			return $c;
		}
		if ( ! $c['manage'] ) {
			return self::deny();
		}
		$p  = self::params( $req );
		$id = FC_DB::insert_tile(
			$c['feed']->id,
			array(
				'pos'     => self::clean_pos( $p['pos'] ?? 0 ),
				'pdate'   => self::clean_date( $p['date'] ?? '' ) ?: gmdate( 'Y-m-d' ),
				'subject' => self::clean_subject( $p['subject'] ?? '' ) ?: 'Nouvelle publication',
				'kind'    => ( $p['kind'] ?? '' ) === 'client' ? 'client' : 'feed',
			)
		);
		return array(
			'tile'    => FC_DB::tile_js( FC_DB::tile( $id ) ),
			'version' => FC_DB::bump( $c['feed']->id ),
		);
	}

	public static function update_tile( WP_REST_Request $req ) {
		$c = self::tile_ctx( $req['tile'] );
		if ( is_wp_error( $c ) ) {
			return $c;
		}
		$p = self::params( $req );
		if ( ! $c['manage'] && ( ! $c['arrange'] || array_diff( array_keys( $p ), array( 'pos' ) ) ) ) {
			return self::deny();
		}
		$f = self::tile_fields( $p, $c['manage'] );
		if ( $c['manage'] && array_key_exists( 'media', $p ) && null === $p['media'] ) {
			FC_DB::delete_media( (int) $c['tile']->media_id );
			$f['media_id']   = null;
			$f['media_type'] = null;
			$f['media_name'] = null;
		}
		FC_DB::update_tile( (int) $c['tile']->id, $f );
		return array(
			'tile'    => FC_DB::tile_js( FC_DB::tile( (int) $c['tile']->id ) ),
			'version' => FC_DB::bump( $c['feed']->id ),
		);
	}

	public static function delete_tile( WP_REST_Request $req ) {
		$c = self::tile_ctx( $req['tile'] );
		if ( is_wp_error( $c ) ) {
			return $c;
		}
		if ( ! $c['manage'] ) {
			return self::deny();
		}
		FC_DB::delete_tile( (int) $c['tile']->id, (int) $c['tile']->media_id );
		return array( 'version' => FC_DB::bump( $c['feed']->id ) );
	}

	/* ---------- visuels ---------- */

	/**
	 * Range un fichier envoyé dans la médiathèque, sous un nom aléatoire,
	 * en ne générant qu'une seule miniature (640 px) : l'envoi reste rapide.
	 */
	private static function store_upload( $file, $tile_id, $feed_id, $title ) {
		if ( empty( $file ) || ! isset( $file['tmp_name'] ) ) {
			return new WP_Error( 'fc_no_file', 'Aucun fichier reçu.', array( 'status' => 400 ) );
		}
		if ( UPLOAD_ERR_INI_SIZE === $file['error'] || UPLOAD_ERR_FORM_SIZE === $file['error'] || $file['size'] > self::MAX_BYTES ) {
			return new WP_Error( 'too_large', 'Fichier trop lourd.', array( 'status' => 413 ) );
		}
		if ( UPLOAD_ERR_OK !== $file['error'] ) {
			return new WP_Error( 'fc_upload', "L'envoi a échoué.", array( 'status' => 400 ) );
		}
		$info  = @getimagesize( $file['tmp_name'] ); // phpcs:ignore WordPress.PHP.NoSilencedErrors
		$types = array(
			IMAGETYPE_JPEG => 'jpg',
			IMAGETYPE_PNG  => 'png',
			IMAGETYPE_WEBP => 'webp',
		);
		if ( ! $info || ! isset( $types[ $info[2] ] ) ) {
			return new WP_Error( 'fc_bad_file', "Ce fichier n'est pas une image JPG, PNG ou WebP.", array( 'status' => 400 ) );
		}
		$file['name']      = 'feed-' . strtolower( wp_generate_password( 20, false, false ) ) . '.' . $types[ $info[2] ];
		$_FILES['fc_file'] = $file;

		require_once ABSPATH . 'wp-admin/includes/file.php';
		require_once ABSPATH . 'wp-admin/includes/media.php';
		require_once ABSPATH . 'wp-admin/includes/image.php';

		$only_grid = function () {
			return array(
				'fc_grid' => array(
					'width'  => 640,
					'height' => 0,
					'crop'   => false,
				),
			);
		};
		add_filter( 'intermediate_image_sizes_advanced', $only_grid, 999 );
		$att = media_handle_upload(
			'fc_file',
			0,
			array( 'post_title' => $title ? $title : 'Visuel du feed' ),
			array(
				'test_form' => false,
				'mimes'     => array(
					'jpg|jpeg|jpe' => 'image/jpeg',
					'png'          => 'image/png',
					'webp'         => 'image/webp',
				),
			)
		);
		remove_filter( 'intermediate_image_sizes_advanced', $only_grid, 999 );

		if ( is_wp_error( $att ) ) {
			return new WP_Error( 'fc_upload', $att->get_error_message(), array( 'status' => 500 ) );
		}
		update_post_meta( $att, '_fc_tile', (int) $tile_id );
		update_post_meta( $att, '_fc_feed', (int) $feed_id );
		return (int) $att;
	}

	public static function upload_media( WP_REST_Request $req ) {
		$c = self::tile_ctx( $req['tile'] );
		if ( is_wp_error( $c ) ) {
			return $c;
		}
		if ( ! $c['arrange'] ) {
			return self::deny();
		}
		$files = $req->get_file_params();
		$type  = 'video' === $req->get_param( 'type' ) ? 'video' : 'image';
		$name  = mb_substr( sanitize_text_field( (string) $req->get_param( 'name' ) ), 0, 250 );
		$att   = self::store_upload( $files['file'] ?? null, (int) $c['tile']->id, $c['feed']->id, $name );
		if ( is_wp_error( $att ) ) {
			return $att;
		}
		$old = (int) $c['tile']->media_id;
		$f   = array(
			'media_id'   => $att,
			'media_type' => $type,
			'media_name' => $name,
		);
		if ( 'video' === $type ) {
			$f['fmt'] = 'reel';
		}
		FC_DB::update_tile( (int) $c['tile']->id, $f );
		if ( $old && $old !== $att ) {
			FC_DB::delete_media( $old );
		}
		return array(
			'tile'    => FC_DB::tile_js( FC_DB::tile( (int) $c['tile']->id ) ),
			'version' => FC_DB::bump( $c['feed']->id ),
		);
	}

	/* ---------- validation ---------- */

	public static function save_review( WP_REST_Request $req ) {
		$c = self::tile_ctx( $req['tile'] );
		if ( is_wp_error( $c ) ) {
			return $c;
		}
		$p         = self::params( $req );
		$validated = ! empty( $p['validated'] );
		$user      = wp_get_current_user();
		$fields    = array(
			'validated'   => $validated ? 1 : 0,
			'changes'     => ! $validated && ! empty( $p['changes'] ) ? 1 : 0,
			'remark'      => mb_substr( sanitize_textarea_field( (string) ( $p['remark'] ?? '' ) ), 0, 4000 ),
			'reviewed_at' => (int) round( microtime( true ) * 1000 ),
			'by_user'     => $c['uid'],
			'by_name'     => $user ? $user->display_name : '',
		);
		FC_DB::save_review( (int) $c['tile']->id, $fields );
		return array(
			'review'  => FC_DB::review_js( (object) $fields ),
			'version' => FC_DB::bump( $c['feed']->id ),
		);
	}

	/* ---------- réglages du feed ---------- */

	public static function save_settings( WP_REST_Request $req ) {
		$c = self::ctx( $req['feed'] );
		if ( is_wp_error( $c ) ) {
			return $c;
		}
		if ( ! $c['manage'] ) {
			return self::deny();
		}
		$p = self::params( $req );
		$s = $c['feed']->settings;
		if ( isset( $p['color'] ) && sanitize_hex_color( $p['color'] ) ) {
			$s['color'] = sanitize_hex_color( $p['color'] );
		}
		if ( isset( $p['ratio'] ) && in_array( $p['ratio'], array( '3/4', '1/1', '4/5' ), true ) ) {
			$s['ratio'] = $p['ratio'];
		}
		if ( isset( $p['months'] ) ) {
			$s['months'] = self::clean_months( $p['months'] );
		}
		if ( isset( $p['clientLabel'] ) && '' !== trim( sanitize_text_field( $p['clientLabel'] ) ) ) {
			$s['clientLabel'] = mb_substr( trim( sanitize_text_field( $p['clientLabel'] ) ), 0, 60 );
		}
		if ( isset( $p['clientArrange'] ) ) {
			$s['clientArrange'] = (bool) $p['clientArrange'];
		}
		FC_DB::update_feed( $c['feed']->id, array( 'settings' => $s ) );
		return array(
			'settings' => $s,
			'version'  => FC_DB::bump( $c['feed']->id ),
		);
	}

	public static function delete_month( WP_REST_Request $req ) {
		global $wpdb;
		$c = self::ctx( $req['feed'] );
		if ( is_wp_error( $c ) ) {
			return $c;
		}
		if ( ! $c['manage'] ) {
			return self::deny();
		}
		$p     = self::params( $req );
		$month = (string) ( $p['month'] ?? '' );
		if ( ! preg_match( '/^\d{4}-\d{2}$/', $month ) ) {
			return new WP_Error( 'fc_bad_month', 'Mois invalide.', array( 'status' => 400 ) );
		}
		$tiles = $wpdb->get_results(
			$wpdb->prepare( 'SELECT id, media_id FROM ' . FC_DB::t( 'tiles' ) . ' WHERE feed_id = %d AND pdate LIKE %s', $c['feed']->id, $wpdb->esc_like( $month . '-' ) . '%' )
		);
		foreach ( $tiles as $t ) {
			FC_DB::delete_tile( (int) $t->id, (int) $t->media_id );
		}
		$s           = $c['feed']->settings;
		$s['months'] = array_values( array_diff( (array) $s['months'], array( $month ) ) );
		FC_DB::update_feed( $c['feed']->id, array( 'settings' => $s ) );
		return array(
			'deleted' => count( $tiles ),
			'version' => FC_DB::bump( $c['feed']->id ),
		);
	}

	/* ---------- import depuis l'export de l'artefact Claude ---------- */

	public static function import_tile( WP_REST_Request $req ) {
		$c = self::ctx( $req['feed'] );
		if ( is_wp_error( $c ) ) {
			return $c;
		}
		if ( ! $c['manage'] ) {
			return self::deny();
		}
		$t = json_decode( (string) $req->get_param( 'tile' ), true );
		if ( ! is_array( $t ) ) {
			return new WP_Error( 'fc_bad_import', 'Case illisible dans le fichier.', array( 'status' => 400 ) );
		}
		$format = self::clean_format( $t['format'] ?? null );
		if ( ! $format && ! empty( $t['reel'] ) ) {
			$format = 'reel';
		}
		$id = FC_DB::insert_tile(
			$c['feed']->id,
			array(
				'pos'     => self::clean_pos( $t['pos'] ?? 0 ),
				'pdate'   => self::clean_date( $t['date'] ?? '' ) ?: '',
				'subject' => self::clean_subject( $t['subject'] ?? '' ) ?: 'Publication',
				'kind'    => ( $t['kind'] ?? '' ) === 'client' ? 'client' : 'feed',
				'fmt'     => $format,
				'folder'  => self::clean_folder( $t['folder'] ?? '' ),
			)
		);

		$warning = null;
		$files   = $req->get_file_params();
		if ( ! empty( $files['file'] ) ) {
			$type = 'video' === $req->get_param( 'media_type' ) ? 'video' : 'image';
			$name = mb_substr( sanitize_text_field( (string) $req->get_param( 'media_name' ) ), 0, 250 );
			$att  = self::store_upload( $files['file'], $id, $c['feed']->id, $name );
			if ( is_wp_error( $att ) ) {
				$warning = $att->get_error_message();
			} else {
				FC_DB::update_tile(
					$id,
					array(
						'media_id'   => $att,
						'media_type' => $type,
						'media_name' => $name,
					)
				);
			}
		}

		$r = json_decode( (string) $req->get_param( 'review' ), true );
		if ( is_array( $r ) && ( ! empty( $r['validated'] ) || ! empty( $r['changes'] ) || ! empty( $r['remark'] ) ) ) {
			FC_DB::save_review(
				$id,
				array(
					'validated'   => ! empty( $r['validated'] ) ? 1 : 0,
					'changes'     => empty( $r['validated'] ) && ! empty( $r['changes'] ) ? 1 : 0,
					'remark'      => mb_substr( sanitize_textarea_field( (string) ( $r['remark'] ?? '' ) ), 0, 4000 ),
					'reviewed_at' => max( 0, (int) ( $r['at'] ?? 0 ) ),
					'by_user'     => null,
					'by_name'     => mb_substr( sanitize_text_field( (string) ( $r['byName'] ?? '' ) ), 0, 190 ),
				)
			);
		}
		return array(
			'tile'    => FC_DB::tile_js( FC_DB::tile( $id ) ),
			'warning' => $warning,
			'version' => FC_DB::bump( $c['feed']->id ),
		);
	}
}
