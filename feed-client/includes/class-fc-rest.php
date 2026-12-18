<?php
/**
 * API utilisée par la page : lecture du feed, cases, visuels, validations, réglages, import.
 * Toutes les écritures passent en POST (certains hébergements bloquent PUT/PATCH/DELETE).
 * Chaque écriture renvoie le nouveau numéro de version du feed.
 */

defined( 'ABSPATH' ) || exit;

class FC_REST {

	const NS        = 'feed-client/v1';
	const MAX_BYTES = 15728640; // 15 Mo : les images sont déjà réduites dans le navigateur avant l'envoi.
	const MAX_VIDEO = 314572800; // 300 Mo : une vidéo est envoyée telle quelle, en morceaux.
	const MAX_SLIDES = 20;        // comme Instagram : 20 visuels au plus dans un carrousel.
	const MAX_SCREENS = 30;       // écrans d'une séquence de stories (une journée).
	const MAX_PARTS  = 3;         // envois en cours en même temps, par personne.
	const CLIENT_DAY = 3221225472; // 3 Go envoyés par jour au plus pour un compte client (filtre fc_client_daily_bytes).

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
		$r( '/feeds/(?P<feed>\d+)/tiles/bulk', 'POST', 'bulk_tiles' );
		$r( '/feeds/(?P<feed>\d+)/questionnaire', 'POST', 'save_questionnaire' );
		$r( '/feeds/(?P<feed>\d+)/docs', 'POST', 'upload_doc' );
		$r( '/feeds/(?P<feed>\d+)/docs/(?P<doc>\d+)', 'POST', 'update_doc' );
		$r( '/feeds/(?P<feed>\d+)/stats', 'POST', 'save_stats' );
		$r( '/feeds/(?P<feed>\d+)/stats/publish', 'POST', 'publish_stats' );
		$r( '/tiles/(?P<tile>\d+)', 'POST', 'update_tile' );
		$r( '/tiles/(?P<tile>\d+)/delete', 'POST', 'delete_tile' );
		$r( '/tiles/(?P<tile>\d+)/slides', 'POST', 'upload_slide' );
		$r( '/tiles/(?P<tile>\d+)/slides/order', 'POST', 'order_slides' );
		$r( '/slides/(?P<slide>\d+)/delete', 'POST', 'delete_slide' );
		$r( '/slides/(?P<slide>\d+)/stickers', 'POST', 'save_stickers' );
		$r( '/tiles/(?P<tile>\d+)/review', 'POST', 'save_review' );
		$r( '/tiles/(?P<tile>\d+)/schedule', 'POST', 'schedule_tile' );
		$r( '/tiles/(?P<tile>\d+)/unschedule', 'POST', 'unschedule_tile' );
		$r( '/tiles/(?P<tile>\d+)/storrito', 'POST', 'storrito_tile' );
		$r( '/tiles/(?P<tile>\d+)/storrito/status', 'POST', 'storrito_status' );
		$r( '/tiles/(?P<tile>\d+)/comments', 'POST', 'add_comment' );
		$r( '/comments/(?P<comment>\d+)/delete', 'POST', 'delete_comment' );
	}

	/* ---------- droits ---------- */

	/** Ce que l'utilisateur connecté peut faire sur un feed. */
	public static function ctx( $feed_id ) {
		$feed = FC_DB::feed( (int) $feed_id );
		if ( ! $feed ) {
			return new WP_Error( 'fc_not_found', "Cet espace n'existe plus.", array( 'status' => 404 ) );
		}
		$uid    = get_current_user_id();
		$manage = current_user_can( 'fc_manage' );
		if ( ! $manage && ! FC_DB::has_access( $feed->id, $uid ) ) {
			return new WP_Error( 'fc_forbidden', "Vous n'avez pas accès à cet espace.", array( 'status' => 403 ) );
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
			return new WP_Error( 'fc_not_found', 'Ce post a été supprimé entre-temps.', array( 'status' => 404 ) );
		}
		$c = self::ctx( (int) $tile->feed_id );
		if ( is_wp_error( $c ) ) {
			return $c;
		}
		$c['tile'] = $tile;
		return $c;
	}

	private static function deny() {
		return new WP_Error( 'fc_forbidden', 'Votre accès ne permet pas cette action.', array( 'status' => 403 ) );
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

	/**
	 * Texte libre d'un commentaire, gardé tel qu'il a été tapé (« <3 », « 12 € < 15 € ») :
	 * il est toujours échappé à l'affichage. Seuls les caractères de contrôle et les lignes vides en trop partent.
	 */
	public static function plain_text( $v ) {
		$v = wp_check_invalid_utf8( str_replace( array( "\r\n", "\r" ), "\n", (string) $v ) );
		$v = preg_replace( '/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/', '', $v );
		return trim( preg_replace( "/\n{3,}/", "\n\n", $v ) );
	}

	/** Légende Instagram : texte libre (échappé à l'affichage), 2 200 caractères au plus. */
	public static function clean_caption( $v ) {
		$v = mb_substr( self::plain_text( $v ), 0, FC_Metricool::MAX_TEXT );
		return '' === $v ? null : $v;
	}

	public static function clean_folder( $v ) {
		$v = trim( (string) $v );
		if ( '' === $v || ! preg_match( '#^https?://#i', $v ) ) {
			return null;
		}
		$v = esc_url_raw( $v, array( 'http', 'https' ) );
		return '' === $v ? null : $v;
	}

	/** Type de case : un post du feed, un post géré par le client, ou une séquence de stories. */
	public static function clean_kind( $v ) {
		return in_array( $v, array( 'client', 'story' ), true ) ? $v : 'feed';
	}

	/** Plus de place pour un visuel ? 20 dans un carrousel, 30 écrans dans une séquence de stories. */
	private static function full( $tile ) {
		$story = 'story' === $tile->kind;
		$max   = $story ? self::MAX_SCREENS : self::MAX_SLIDES;
		if ( count( FC_DB::slides_of( (int) $tile->id ) ) < $max ) {
			return null;
		}
		return new WP_Error(
			'fc_too_many',
			$story ? 'Cette séquence a déjà ' . $max . ' écrans : créez une autre story pour la suite.' : 'Ce post a déjà ' . $max . ' visuels, le maximum d’un carrousel Instagram.',
			array( 'status' => 400 )
		);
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
			$f['kind'] = self::clean_kind( $p['kind'] );
		}
		if ( array_key_exists( 'format', $p ) ) {
			$f['fmt'] = self::clean_format( $p['format'] );
		}
		if ( array_key_exists( 'folder', $p ) ) {
			$f['folder'] = self::clean_folder( $p['folder'] );
		}
		if ( array_key_exists( 'caption', $p ) ) {
			$f['caption'] = self::clean_caption( $p['caption'] );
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
				'kind'    => self::clean_kind( $p['kind'] ?? '' ),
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
		FC_DB::update_tile( (int) $c['tile']->id, $f );
		if ( $c['manage'] && array_key_exists( 'media', $p ) && null === $p['media'] ) {
			foreach ( FC_DB::slides_of( (int) $c['tile']->id ) as $s ) {
				FC_DB::delete_slide( $s );
			}
			FC_DB::sync_cover( (int) $c['tile']->id );
		}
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
		$err = FC_DB::delete_tile( (int) $c['tile']->id, (int) $c['tile']->media_id );
		$out = array( 'version' => FC_DB::bump( $c['feed']->id ) );
		if ( $err ) {
			$out['warn'] = 'Supprimé ici, mais pas dans Metricool (' . $err->get_error_message() . ') : retire-le aussi de ton planning Metricool.';
		}
		return $out;
	}

	/* ---------- Metricool (agence uniquement) ---------- */

	public static function schedule_tile( WP_REST_Request $req ) {
		$c = self::tile_ctx( $req['tile'] );
		if ( is_wp_error( $c ) ) {
			return $c;
		}
		if ( ! $c['manage'] ) {
			return self::deny();
		}
		$p       = self::params( $req );
		$nets    = isset( $p['nets'] ) && is_array( $p['nets'] ) ? array_map( 'sanitize_key', array_filter( $p['nets'], 'is_string' ) ) : null;
		$res     = FC_Metricool::schedule( $c['tile'], (string) ( $p['time'] ?? '' ), ! empty( $p['draft'] ), $nets );
		$version = FC_DB::bump( $c['feed']->id ); // même en cas d'erreur : une reprogrammation a pu retirer l'ancienne version.
		if ( is_wp_error( $res ) ) {
			return $res;
		}
		return array(
			'tile'    => FC_DB::tile_js( FC_DB::tile( (int) $c['tile']->id ) ),
			'warn'    => $res['warn'],
			'version' => $version,
		);
	}

	public static function unschedule_tile( WP_REST_Request $req ) {
		$c = self::tile_ctx( $req['tile'] );
		if ( is_wp_error( $c ) ) {
			return $c;
		}
		if ( ! $c['manage'] ) {
			return self::deny();
		}
		$res = FC_Metricool::cancel( $c['tile'] );
		if ( is_wp_error( $res ) ) {
			return $res;
		}
		return array(
			'tile'    => FC_DB::tile_js( FC_DB::tile( (int) $c['tile']->id ) ),
			'version' => FC_DB::bump( $c['feed']->id ),
		);
	}

	/* ---------- Storrito : stories avec stickers (agence uniquement) ---------- */

	/** Stickers d'un écran de story : { pos, items }. Une liste vide les retire. */
	public static function save_stickers( WP_REST_Request $req ) {
		$s = FC_DB::slide( (int) $req['slide'] );
		if ( ! $s ) {
			return new WP_Error( 'fc_not_found', 'Cet écran a été retiré entre-temps.', array( 'status' => 404 ) );
		}
		$c = self::tile_ctx( (int) $s->tile_id );
		if ( is_wp_error( $c ) ) {
			return $c;
		}
		if ( ! $c['manage'] ) {
			return self::deny();
		}
		if ( 'story' !== $c['tile']->kind ) {
			return new WP_Error( 'fc_st_kind', 'Les stickers se posent sur les stories.', array( 'status' => 400 ) );
		}
		$p   = self::params( $req );
		$stk = FC_Storrito::clean_stickers( $p['stickers'] ?? null );
		if ( is_wp_error( $stk ) ) {
			return $stk;
		}
		FC_DB::set_stickers( (int) $s->id, $stk );
		return array(
			'tile'    => FC_DB::tile_js( FC_DB::tile( (int) $s->tile_id ) ),
			'version' => FC_DB::bump( $c['feed']->id ),
		);
	}

	public static function storrito_tile( WP_REST_Request $req ) {
		$c = self::tile_ctx( $req['tile'] );
		if ( is_wp_error( $c ) ) {
			return $c;
		}
		if ( ! $c['manage'] ) {
			return self::deny();
		}
		$p       = self::params( $req );
		$screen  = isset( $p['screen'] ) && is_numeric( $p['screen'] ) ? (int) $p['screen'] : null; // la page envoie les écrans un par un
		$res     = FC_Storrito::schedule( $c['tile'], (string) ( $p['time'] ?? '' ), isset( $p['fb'] ) ? ! empty( $p['fb'] ) : null, $screen );
		$version = FC_DB::bump( $c['feed']->id ); // même en cas d'erreur : une reprogrammation a pu retirer l'ancienne version.
		if ( is_wp_error( $res ) ) {
			return $res;
		}
		return array(
			'tile'    => FC_DB::tile_js( FC_DB::tile( (int) $c['tile']->id ) ),
			'warn'    => $res['warn'],
			'warns'   => $res['warns'],
			'next'    => $res['next'],
			'version' => $version,
		);
	}

	/** Où en est une story programmée sur Storrito, écran par écran, avec l'aperçu de chacun. */
	public static function storrito_status( WP_REST_Request $req ) {
		$c = self::tile_ctx( $req['tile'] );
		if ( is_wp_error( $c ) ) {
			return $c;
		}
		if ( ! $c['manage'] ) {
			return self::deny();
		}
		$res = FC_Storrito::check( $c['tile'] );
		if ( is_wp_error( $res ) ) {
			return $res;
		}
		return array(
			'tile'    => FC_DB::tile_js( FC_DB::tile( (int) $c['tile']->id ) ),
			'version' => FC_DB::bump( $c['feed']->id ),
		);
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
			array(
				'post_title'  => $title ? $title : 'Visuel du feed',
				'post_status' => 'private', // absent de l'API publique des médias et des pages de pièce jointe
			),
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

	/* ---------- visuels d'un post : images (carrousel) et vidéos ---------- */

	/** Dossier des envois en cours, fermé au public. */
	private static function tmp_dir() {
		$up = wp_upload_dir( null, false );
		if ( ! empty( $up['error'] ) ) {
			return new WP_Error( 'fc_upload', "Le dossier des fichiers du site n'est pas accessible.", array( 'status' => 500 ) );
		}
		$dir = trailingslashit( $up['basedir'] ) . 'fc-tmp';
		if ( ! is_dir( $dir ) ) {
			wp_mkdir_p( $dir );
			file_put_contents( $dir . '/index.php', "<?php // Silence.\n" ); // phpcs:ignore WordPress.WP.AlternativeFunctions
			file_put_contents( $dir . '/.htaccess', "<IfModule mod_authz_core.c>\nRequire all denied\n</IfModule>\n<IfModule !mod_authz_core.c>\nDeny from all\n</IfModule>\n" ); // phpcs:ignore WordPress.WP.AlternativeFunctions
		}
		if ( ! is_dir( $dir ) || ! wp_is_writable( $dir ) ) {
			return new WP_Error( 'fc_upload', "Le dossier des fichiers du site n'est pas accessible en écriture.", array( 'status' => 500 ) );
		}
		return $dir;
	}

	/** Supprime les envois abandonnés (rien reçu depuis 2 heures). */
	private static function sweep_tmp( $dir ) {
		foreach ( (array) glob( $dir . '/*.part' ) as $f ) {
			if ( $f && filemtime( $f ) < time() - 2 * HOUR_IN_SECONDS ) {
				wp_delete_file( $f );
			}
		}
	}

	/** Extension d'une vidéo d'après son contenu (MP4, MOV ou WebM), ou null. */
	private static function video_ext( $path ) {
		$h = file_get_contents( $path, false, null, 0, 12 ); // phpcs:ignore WordPress.WP.AlternativeFunctions
		if ( ! is_string( $h ) || strlen( $h ) < 12 ) {
			return null;
		}
		if ( 'ftyp' === substr( $h, 4, 4 ) ) {
			return 'qt  ' === substr( $h, 8, 4 ) ? 'mov' : 'mp4';
		}
		if ( "\x1A\x45\xDF\xA3" !== substr( $h, 0, 4 ) ) {
			return null;
		}
		return 'webm';
	}

	/** Une vraie vidéo : l'analyse du fichier y trouve une durée ou une taille d'image. */
	private static function is_real_video( $path ) {
		require_once ABSPATH . 'wp-admin/includes/media.php';
		$m = wp_read_video_metadata( $path );
		return is_array( $m ) && ( ! empty( $m['length'] ) || ! empty( $m['width'] ) );
	}

	/** Octets envoyés par un compte client ces dernières 24 heures. */
	private static function sent_today( $uid ) {
		$log = get_user_meta( $uid, 'fc_upload_log', true );
		$log = is_array( $log ) ? $log : array();
		$day = time() - DAY_IN_SECONDS;
		return array_filter(
			$log,
			function ( $e ) use ( $day ) {
				return is_array( $e ) && (int) ( $e[0] ?? 0 ) > $day;
			}
		);
	}

	/**
	 * Ajoute un visuel à un post. Le fichier arrive en morceaux (offset, total) : une vidéo
	 * de plusieurs centaines de Mo passe même si l'hébergement limite la taille d'un envoi.
	 * Les images sont déjà réduites dans le navigateur et tiennent en un seul morceau.
	 * Avec « replace », le nouveau visuel prend la place d'un visuel existant.
	 */
	public static function upload_slide( WP_REST_Request $req ) {
		$c = self::tile_ctx( $req['tile'] );
		if ( is_wp_error( $c ) ) {
			return $c;
		}
		if ( ! $c['arrange'] ) {
			return self::deny();
		}
		$tile_id = (int) $c['tile']->id;
		$token   = (string) $req->get_param( 'token' );
		$offset  = (int) $req->get_param( 'offset' );
		$total   = (int) $req->get_param( 'total' );
		$type    = 'video' === $req->get_param( 'type' ) ? 'video' : 'image';
		$name    = mb_substr( sanitize_text_field( (string) $req->get_param( 'name' ) ), 0, 250 );
		if ( ! preg_match( '/^[a-z0-9]{16,40}$/', $token ) || $offset < 0 || $total <= 0 ) {
			return new WP_Error( 'fc_upload', "L'envoi a échoué.", array( 'status' => 400 ) );
		}
		if ( $total > ( 'video' === $type ? self::MAX_VIDEO : self::MAX_BYTES ) ) {
			return new WP_Error(
				'fc_too_large',
				'video' === $type ? 'Cette vidéo dépasse ' . size_format( self::MAX_VIDEO ) . '. Exportez-la en 1080p (MP4) pour l’alléger.' : 'Cette image est trop lourde.',
				array( 'status' => 413 )
			);
		}
		$files = $req->get_file_params();
		$chunk = $files['chunk'] ?? null;
		if ( empty( $chunk['tmp_name'] ) || UPLOAD_ERR_OK !== $chunk['error'] ) {
			$big = $chunk && in_array( $chunk['error'], array( UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE ), true );
			return new WP_Error( $big ? 'too_large' : 'fc_upload', $big ? 'Fichier trop lourd.' : "L'envoi a échoué.", array( 'status' => $big ? 413 : 400 ) );
		}
		$dir = self::tmp_dir();
		if ( is_wp_error( $dir ) ) {
			return $dir;
		}
		$uid     = get_current_user_id();
		$part    = $dir . '/' . $uid . '-' . $tile_id . '-' . $token . '.part';
		$replace = (int) $req->get_param( 'replace' );
		if ( 0 === $offset ) {
			self::sweep_tmp( $dir );
			if ( file_exists( $part ) ) {
				wp_delete_file( $part );
			}
			$full = $replace ? null : self::full( $c['tile'] );
			if ( $full ) {
				return $full;
			}
			// Ses envois interrompus (rien reçu depuis 10 min) ne comptent plus : seuls les envois vivants sont limités.
			$mine = array_filter( (array) glob( $dir . '/' . $uid . '-*.part' ) );
			foreach ( $mine as $k => $f ) {
				if ( filemtime( $f ) < time() - 10 * MINUTE_IN_SECONDS ) {
					wp_delete_file( $f );
					unset( $mine[ $k ] );
				}
			}
			if ( count( $mine ) >= self::MAX_PARTS ) {
				return new WP_Error( 'fc_busy', 'Plusieurs envois sont déjà en cours : attendez qu’ils se terminent.', array( 'status' => 429 ) );
			}
			if ( ! $c['manage'] ) {
				$budget = (int) apply_filters( 'fc_client_daily_bytes', self::CLIENT_DAY, $uid );
				$sent   = array_sum( array_map( function ( $e ) { return (int) ( $e[1] ?? 0 ); }, self::sent_today( $uid ) ) );
				if ( $sent + $total > $budget ) {
					return new WP_Error( 'fc_quota', 'La limite d’envoi de la journée est atteinte (' . size_format( $budget ) . '). Réessayez demain ou contactez l’agence.', array( 'status' => 429 ) );
				}
			}
		}
		clearstatcache( true, $part );
		$have = file_exists( $part ) ? (int) filesize( $part ) : 0;
		$len  = (int) filesize( $chunk['tmp_name'] );
		if ( $offset + $len === $have && $offset < $have ) {
			// Morceau déjà reçu : le navigateur le renvoie après une coupure, on ne l'ajoute pas deux fois.
			$len = 0;
		} elseif ( $offset !== $have ) {
			return new WP_Error( 'fc_chunk', "L'envoi a été interrompu. Réessayez.", array( 'status' => 409 ) );
		}
		if ( $len ) {
			$in  = fopen( $chunk['tmp_name'], 'rb' ); // phpcs:ignore WordPress.WP.AlternativeFunctions
			$out = fopen( $part, 'ab' ); // phpcs:ignore WordPress.WP.AlternativeFunctions
			$ok  = $in && $out && false !== stream_copy_to_stream( $in, $out );
			if ( $in ) {
				fclose( $in ); // phpcs:ignore WordPress.WP.AlternativeFunctions
			}
			if ( $out ) {
				fclose( $out ); // phpcs:ignore WordPress.WP.AlternativeFunctions
			}
			if ( ! $ok ) {
				return new WP_Error( 'fc_upload', "L'envoi a échoué : l'espace disque de l'hébergement est peut-être plein.", array( 'status' => 500 ) );
			}
			clearstatcache( true, $part );
			$have = (int) filesize( $part );
		}
		if ( $have > $total ) {
			wp_delete_file( $part );
			return new WP_Error( 'fc_chunk', "L'envoi a été interrompu. Réessayez.", array( 'status' => 409 ) );
		}
		if ( $have < $total ) {
			return array( 'received' => $have );
		}

		// Fichier complet : vérification du contenu, puis rangement dans la médiathèque.
		$title = $name ? $name : $c['tile']->subject;
		if ( 'video' === $type ) {
			$ext   = self::video_ext( $part );
			$mimes = array(
				'mp4'  => 'video/mp4',
				'mov'  => 'video/quicktime',
				'webm' => 'video/webm',
			);
			if ( ! $ext || ! self::is_real_video( $part ) ) {
				wp_delete_file( $part );
				return new WP_Error( 'fc_bad_file', "Ce fichier n'est pas une vidéo MP4, MOV ou WebM lisible.", array( 'status' => 400 ) );
			}
		} else {
			$info  = @getimagesize( $part ); // phpcs:ignore WordPress.PHP.NoSilencedErrors
			$types = array(
				IMAGETYPE_JPEG => 'jpg',
				IMAGETYPE_PNG  => 'png',
				IMAGETYPE_WEBP => 'webp',
			);
			if ( ! $info || ! isset( $types[ $info[2] ] ) ) {
				wp_delete_file( $part );
				return new WP_Error( 'fc_bad_file', "Ce fichier n'est pas une image JPG, PNG ou WebP.", array( 'status' => 400 ) );
			}
			$ext   = $types[ $info[2] ];
			$mimes = array(
				'jpg'  => 'image/jpeg',
				'png'  => 'image/png',
				'webp' => 'image/webp',
			);
		}
		$full = $replace ? null : self::full( $c['tile'] );
		if ( $full ) {
			wp_delete_file( $part );
			return $full;
		}
		$att = self::sideload( $part, 'feed-' . strtolower( wp_generate_password( 20, false, false ) ) . '.' . $ext, $mimes, $title, $tile_id, $c['feed']->id );
		if ( is_wp_error( $att ) ) {
			return $att;
		}
		if ( ! $c['manage'] ) {
			$log   = self::sent_today( $uid );
			$log[] = array( time(), $total );
			update_user_meta( $uid, 'fc_upload_log', array_slice( array_values( $log ), -200 ) );
		}

		$warning = null;
		$poster  = null;
		if ( 'video' === $type ) {
			if ( ! empty( $files['poster'] ) ) {
				$poster = self::store_upload( $files['poster'], $tile_id, $c['feed']->id, $title );
			}
			if ( ! $poster || is_wp_error( $poster ) ) {
				$poster  = null;
				$warning = 'La vidéo est en ligne, mais sans image de couverture.';
			}
		}

		$fields = array(
			'att_id'    => $att,
			'poster_id' => $poster,
			'type'      => $type,
			'name'      => $name,
		);
		$old    = $replace ? FC_DB::slide( $replace ) : null;
		if ( $old && (int) $old->tile_id === $tile_id ) {
			$fields['pos']      = (float) $old->pos;
			$fields['stickers'] = $old->stickers ?? null; // le nouveau visuel garde les stickers de l'écran.
			FC_DB::delete_slide( $old, $c['manage'] ? 0 : $uid );
		}
		FC_DB::add_slide( $tile_id, $fields );
		FC_DB::sync_cover( $tile_id );
		FC_Notify::record(
			$c['feed'],
			'upload',
			array(
				'tile'    => $tile_id,
				'kind'    => $c['tile']->kind,
				'subject' => $c['tile']->subject,
				'date'    => $c['tile']->pdate,
			)
		);
		return array(
			'tile'    => FC_DB::tile_js( FC_DB::tile( $tile_id ) ),
			'warning' => $warning,
			'version' => FC_DB::bump( $c['feed']->id ),
		);
	}

	/** Range un fichier complet dans la médiathèque (seule la miniature de 640 px est générée pour une image). */
	private static function sideload( $path, $filename, $mimes, $title, $tile_id, $feed_id ) {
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
		$only_mimes = function () use ( $mimes ) {
			return $mimes;
		};
		add_filter( 'intermediate_image_sizes_advanced', $only_grid, 999 );
		add_filter( 'upload_mimes', $only_mimes, 999 );
		$att = media_handle_sideload(
			array(
				'name'     => $filename,
				'tmp_name' => $path,
			),
			0,
			$title,
			array( 'post_status' => 'private' )
		);
		remove_filter( 'upload_mimes', $only_mimes, 999 );
		remove_filter( 'intermediate_image_sizes_advanced', $only_grid, 999 );
		if ( file_exists( $path ) ) {
			wp_delete_file( $path );
		}
		if ( is_wp_error( $att ) ) {
			return new WP_Error( 'fc_upload', $att->get_error_message(), array( 'status' => 500 ) );
		}
		update_post_meta( $att, '_fc_tile', (int) $tile_id );
		update_post_meta( $att, '_fc_feed', (int) $feed_id );
		return (int) $att;
	}

	/** Nouvel ordre des visuels d'un post (le premier devient la couverture). */
	public static function order_slides( WP_REST_Request $req ) {
		$c = self::tile_ctx( $req['tile'] );
		if ( is_wp_error( $c ) ) {
			return $c;
		}
		if ( ! $c['arrange'] ) {
			return self::deny();
		}
		$p    = self::params( $req );
		$mine = wp_list_pluck( FC_DB::slides_of( (int) $c['tile']->id ), 'id' );
		$mine = array_map( 'strval', $mine );
		$ids  = array_values( array_intersect( array_map( 'strval', (array) ( $p['ids'] ?? array() ) ), $mine ) );
		// Les visuels absents de la liste (ajoutés entre-temps) restent à la fin.
		$ids = array_merge( $ids, array_values( array_diff( $mine, $ids ) ) );
		FC_DB::order_slides( (int) $c['tile']->id, $ids );
		FC_DB::sync_cover( (int) $c['tile']->id );
		return array(
			'tile'    => FC_DB::tile_js( FC_DB::tile( (int) $c['tile']->id ) ),
			'version' => FC_DB::bump( $c['feed']->id ),
		);
	}

	public static function delete_slide( WP_REST_Request $req ) {
		$s = FC_DB::slide( (int) $req['slide'] );
		if ( ! $s ) {
			return new WP_Error( 'fc_not_found', 'Ce visuel a déjà été retiré.', array( 'status' => 404 ) );
		}
		$c = self::tile_ctx( (int) $s->tile_id );
		if ( is_wp_error( $c ) ) {
			return $c;
		}
		if ( ! $c['arrange'] ) {
			return self::deny();
		}
		FC_DB::delete_slide( $s, $c['manage'] ? 0 : $c['uid'] );
		FC_DB::sync_cover( (int) $s->tile_id );
		return array(
			'tile'    => FC_DB::tile_js( FC_DB::tile( (int) $s->tile_id ) ),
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
			'remark'      => '',
			'reviewed_at' => (int) round( microtime( true ) * 1000 ),
			'by_user'     => $c['uid'],
			'by_name'     => FC_DB::person_name( $user ),
		);
		FC_DB::save_review( (int) $c['tile']->id, $fields );
		FC_Notify::record(
			$c['feed'],
			'review',
			array(
				'tile'      => (int) $c['tile']->id,
				'kind'      => $c['tile']->kind,
				'subject'   => $c['tile']->subject,
				'date'      => $c['tile']->pdate,
				'validated' => (bool) $fields['validated'],
				'changes'   => (bool) $fields['changes'],
				// Déjà programmé dans Metricool alors que le client revient sur sa validation : l'e-mail le signale.
				'sched'     => ! $fields['validated'] && null !== FC_Metricool::sched_of( $c['tile'] ),
			)
		);
		return array(
			'review'  => FC_DB::review_js( (object) $fields ),
			'version' => FC_DB::bump( $c['feed']->id ),
		);
	}

	/* ---------- commentaires : l'agence comme le client écrivent sous chaque post ---------- */

	const MAX_COMMENT = 4000;

	public static function add_comment( WP_REST_Request $req ) {
		$c = self::tile_ctx( $req['tile'] );
		if ( is_wp_error( $c ) ) {
			return $c;
		}
		$p    = self::params( $req );
		$body = self::plain_text( $p['body'] ?? '' );
		if ( '' === $body ) {
			return new WP_Error( 'fc_empty', 'Le commentaire est vide.', array( 'status' => 400 ) );
		}
		$body = mb_substr( $body, 0, self::MAX_COMMENT );
		$user = wp_get_current_user();
		$id   = FC_DB::add_comment(
			(int) $c['tile']->id,
			array(
				'user_id'    => $c['uid'],
				'author'     => FC_DB::person_name( $user ),
				'role'       => $c['manage'] ? 'agency' : 'client',
				'body'       => $body,
				'created_at' => (int) round( microtime( true ) * 1000 ),
			)
		);
		FC_Notify::record(
			$c['feed'],
			'comment',
			array(
				'comment' => $id,
				'tile'    => (int) $c['tile']->id,
				'kind'    => $c['tile']->kind,
				'subject' => $c['tile']->subject,
				'date'    => $c['tile']->pdate,
				'remark'  => $body,
			)
		);
		return array(
			'comment' => FC_DB::comment_js( FC_DB::comment( $id ) ),
			'version' => FC_DB::bump( $c['feed']->id ),
		);
	}

	/** Chacun peut retirer ses propres commentaires ; l'agence peut retirer tous ceux de ses espaces. */
	public static function delete_comment( WP_REST_Request $req ) {
		$row = FC_DB::comment( (int) $req['comment'] );
		if ( ! $row ) {
			return new WP_Error( 'fc_not_found', 'Ce commentaire a déjà été supprimé.', array( 'status' => 404 ) );
		}
		$c = self::tile_ctx( (int) $row->tile_id );
		if ( is_wp_error( $c ) ) {
			return $c;
		}
		if ( ! $c['manage'] && (int) $row->user_id !== (int) $c['uid'] ) {
			return self::deny();
		}
		FC_DB::delete_comment( $row->id );
		return array(
			'deleted' => (string) $row->id,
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
		if ( isset( $p['type'] ) && isset( FC_DB::TYPES[ $p['type'] ] ) ) {
			$s['type'] = $p['type'];
		}
		if ( array_key_exists( 'tabs', $p ) ) {
			$s['tabs'] = is_array( $p['tabs'] ) ? array_values( array_intersect( array_keys( FC_DB::TABS ), $p['tabs'] ) ) : null;
		}
		FC_DB::update_feed( $c['feed']->id, array( 'settings' => $s ) );
		return array(
			'space'    => array(
				'type' => FC_DB::type_of( $s ),
				'tabs' => FC_DB::tabs_of( $s ),
			),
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
		// Les posts du mois s'en vont ; ses stories restent (elles ont leur propre onglet).
		$tiles = $wpdb->get_results(
			$wpdb->prepare( 'SELECT id, media_id FROM ' . FC_DB::t( 'tiles' ) . " WHERE feed_id = %d AND kind <> 'story' AND pdate LIKE %s", $c['feed']->id, $wpdb->esc_like( $month . '-' ) . '%' )
		);
		$left = 0;
		foreach ( $tiles as $t ) {
			if ( FC_DB::delete_tile( (int) $t->id, (int) $t->media_id ) ) {
				$left++;
			}
		}
		$s           = $c['feed']->settings;
		$s['months'] = array_values( array_diff( (array) $s['months'], array( $month ) ) );
		FC_DB::update_feed( $c['feed']->id, array( 'settings' => $s ) );
		$out = array(
			'deleted' => count( $tiles ),
			'version' => FC_DB::bump( $c['feed']->id ),
		);
		if ( $left ) {
			$out['warn'] = $left . ' post' . ( $left > 1 ? 's programmés' : ' programmé' ) . ' dans Metricool n’' . ( $left > 1 ? 'ont' : 'a' ) . ' pas pu y être retiré' . ( $left > 1 ? 's' : '' ) . ' : vérifie ton planning Metricool.';
		}
		return $out;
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
				'kind'    => self::clean_kind( $t['kind'] ?? '' ),
				'fmt'     => $format,
				'folder'  => self::clean_folder( $t['folder'] ?? '' ),
			)
		);

		$warning = null;
		$files   = $req->get_file_params();
		if ( ! empty( $files['file'] ) ) {
			$name = mb_substr( sanitize_text_field( (string) $req->get_param( 'media_name' ) ), 0, 250 );
			$att  = self::store_upload( $files['file'], $id, $c['feed']->id, $name );
			if ( is_wp_error( $att ) ) {
				$warning = $att->get_error_message();
			} else {
				// Les anciennes vidéos de l'artefact n'ont qu'une image extraite : elle est rangée comme une image.
				FC_DB::add_slide(
					$id,
					array(
						'att_id' => $att,
						'type'   => 'image',
						'name'   => $name,
					)
				);
				FC_DB::sync_cover( $id );
			}
		}

		$r = json_decode( (string) $req->get_param( 'review' ), true );
		if ( is_array( $r ) && ( ! empty( $r['validated'] ) || ! empty( $r['changes'] ) || ! empty( $r['remark'] ) ) ) {
			$at      = max( 0, (int) ( $r['at'] ?? 0 ) );
			$by_name = mb_substr( sanitize_text_field( (string) ( $r['byName'] ?? '' ) ), 0, 190 );
			FC_DB::save_review(
				$id,
				array(
					'validated'   => ! empty( $r['validated'] ) ? 1 : 0,
					'changes'     => empty( $r['validated'] ) && ! empty( $r['changes'] ) ? 1 : 0,
					'remark'      => '',
					'reviewed_at' => $at,
					'by_user'     => null,
					'by_name'     => $by_name,
				)
			);
			// L'ancienne remarque du client devient le premier commentaire du post.
			$remark = self::plain_text( $r['remark'] ?? '' );
			if ( '' !== $remark ) {
				FC_DB::add_comment(
					$id,
					array(
						'user_id'    => null,
						'author'     => '' !== $by_name ? $by_name : 'Client',
						'role'       => 'client',
						'body'       => mb_substr( $remark, 0, self::MAX_COMMENT ),
						'created_at' => $at,
					)
				);
			}
		}
		return array(
			'tile'    => FC_DB::tile_js( FC_DB::tile( $id ) ),
			'warning' => $warning,
			'version' => FC_DB::bump( $c['feed']->id ),
		);
	}

	/* ---------- import Excel : plusieurs posts d'un coup ---------- */

	/**
	 * Crée les posts d'un tableau (date + titre, format et lien facultatifs).
	 * Les doublons (même date et même titre) sont ignorés, et chaque post est rangé à sa place selon sa date.
	 */
	public static function bulk_tiles( WP_REST_Request $req ) {
		global $wpdb;
		$c = self::ctx( $req['feed'] );
		if ( is_wp_error( $c ) ) {
			return $c;
		}
		if ( ! $c['manage'] ) {
			return self::deny();
		}
		$p    = self::params( $req );
		$rows = is_array( $p['rows'] ?? null ) ? array_slice( $p['rows'], 0, 1000 ) : array();

		$existing = $wpdb->get_results( $wpdb->prepare( 'SELECT pos, pdate, subject, kind FROM ' . FC_DB::t( 'tiles' ) . ' WHERE feed_id = %d ORDER BY pos ASC', $c['feed']->id ) );
		$seen     = array();
		$by_month = array();
		foreach ( $existing as $e ) {
			$seen[ ( 'story' === $e->kind ? 'story|' : '' ) . $e->pdate . '|' . mb_strtolower( trim( $e->subject ) ) ] = true;
			$by_month[ substr( $e->pdate, 0, 7 ) ][]                      = array(
				'pos'  => (float) $e->pos,
				'date' => $e->pdate,
			);
		}

		$clean   = array();
		$skipped = 0;
		$dupes   = 0;
		foreach ( $rows as $r ) {
			$d = is_array( $r ) ? self::clean_date( $r['date'] ?? '' ) : null;
			$s = is_array( $r ) ? self::clean_subject( $r['subject'] ?? '' ) : null;
			if ( ! $d || null === $s ) {
				$skipped++;
				continue;
			}
			// « Story » dans la colonne Format : la ligne devient une séquence de stories.
			$kind = 'story' === ( $r['format'] ?? '' ) ? 'story' : self::clean_kind( $r['kind'] ?? '' );
			$key  = ( 'story' === $kind ? 'story|' : '' ) . $d . '|' . mb_strtolower( $s );
			if ( isset( $seen[ $key ] ) ) {
				$dupes++;
				continue;
			}
			$seen[ $key ] = true;
			$clean[]      = array(
				'pdate'   => $d,
				'subject' => $s,
				'fmt'     => 'story' === $kind ? null : self::clean_format( $r['format'] ?? null ),
				'folder'  => self::clean_folder( $r['folder'] ?? '' ),
				'kind'    => $kind,
				'caption' => 'story' === $kind ? null : self::clean_caption( $r['caption'] ?? '' ),
			);
		}

		// Du plus récent au plus ancien : chaque post est inséré avant le premier post plus ancien de son mois.
		usort(
			$clean,
			function ( $a, $b ) {
				return strcmp( $b['pdate'], $a['pdate'] );
			}
		);
		$created = array();
		foreach ( $clean as $row ) {
			$m    = substr( $row['pdate'], 0, 7 );
			$list = $by_month[ $m ] ?? array();
			$idx  = count( $list );
			foreach ( $list as $i => $it ) {
				if ( strcmp( $it['date'], $row['pdate'] ) < 0 ) {
					$idx = $i;
					break;
				}
			}
			$prev       = $idx > 0 ? $list[ $idx - 1 ] : null;
			$next       = $list[ $idx ] ?? null;
			$row['pos'] = $prev && $next ? ( $prev['pos'] + $next['pos'] ) / 2 : ( $prev ? $prev['pos'] + 1 : ( $next ? $next['pos'] - 1 : 0 ) );
			$id         = FC_DB::insert_tile( $c['feed']->id, $row );
			array_splice(
				$list,
				$idx,
				0,
				array(
					array(
						'pos'  => $row['pos'],
						'date' => $row['pdate'],
					),
				)
			);
			$by_month[ $m ] = $list;
			$created[]      = FC_DB::tile_js( FC_DB::tile( $id ) );
		}

		return array(
			'created'    => count( $created ),
			'tiles'      => $created,
			'skipped'    => $skipped,
			'duplicates' => $dupes,
			'version'    => FC_DB::bump( $c['feed']->id ),
		);
	}

	/* ---------- questionnaire de démarrage ---------- */

	public static function save_questionnaire( WP_REST_Request $req ) {
		$c = self::ctx( $req['feed'] );
		if ( is_wp_error( $c ) ) {
			return $c;
		}
		if ( ! in_array( 'questionnaire', FC_DB::tabs_of( $c['feed']->settings ), true ) ) {
			return new WP_Error( 'fc_forbidden', "Le questionnaire n'est pas activé pour cet espace.", array( 'status' => 403 ) );
		}
		$p       = self::params( $req );
		$stored  = FC_DB::get_meta( $c['feed']->id, 'questionnaire', array() );
		$stored  = is_array( $stored ) ? $stored : array();
		$answers = is_array( $stored['answers'] ?? null ) ? $stored['answers'] : array();
		$labels  = is_array( $stored['labels'] ?? null ) ? $stored['labels'] : array();

		$known = array();
		foreach ( FC_DB::questionnaire_def() as $sec ) {
			foreach ( $sec['questions'] as $q ) {
				$known[ $q['id'] ] = $q['label'];
			}
		}
		if ( is_array( $p['answers'] ?? null ) ) {
			foreach ( $p['answers'] as $id => $val ) {
				$id = (string) $id;
				if ( ! isset( $known[ $id ] ) && ! isset( $answers[ $id ] ) ) {
					continue; // seulement les questions du formulaire (ou d'anciennes réponses déjà enregistrées)
				}
				$val = mb_substr( trim( sanitize_textarea_field( (string) $val ) ), 0, 5000 );
				if ( '' === $val ) {
					unset( $answers[ $id ], $labels[ $id ] );
				} else {
					$answers[ $id ] = $val;
					if ( isset( $known[ $id ] ) ) {
						$labels[ $id ] = $known[ $id ];
					}
				}
			}
		}
		$user                = wp_get_current_user();
		$stored['answers']   = $answers;
		$stored['labels']    = $labels;
		$stored['updatedAt'] = (int) round( microtime( true ) * 1000 );
		$stored['byName']    = $user ? $user->display_name : '';
		if ( ! empty( $p['submit'] ) ) {
			$stored['status']      = 'submitted';
			$stored['submittedAt'] = $stored['updatedAt'];
			FC_Notify::record( $c['feed'], 'questionnaire', array( 'answered' => count( $answers ) ) );
		}
		FC_DB::set_meta( $c['feed']->id, 'questionnaire', $stored );
		return array(
			'questionnaire' => FC_DB::questionnaire_js( $stored ),
			'version'       => FC_DB::bump( $c['feed']->id ),
		);
	}

	/* ---------- stratégie : documents PDF ---------- */

	public static function upload_doc( WP_REST_Request $req ) {
		$c = self::ctx( $req['feed'] );
		if ( is_wp_error( $c ) ) {
			return $c;
		}
		if ( ! $c['manage'] ) {
			return self::deny();
		}
		$files = $req->get_file_params();
		$file  = $files['file'] ?? null;
		if ( empty( $file ) || ! isset( $file['tmp_name'] ) ) {
			return new WP_Error( 'fc_no_file', 'Aucun fichier reçu.', array( 'status' => 400 ) );
		}
		if ( UPLOAD_ERR_INI_SIZE === $file['error'] || UPLOAD_ERR_FORM_SIZE === $file['error'] ) {
			return new WP_Error( 'fc_too_large', 'Ce PDF dépasse la taille autorisée par ton hébergement (' . size_format( wp_max_upload_size() ) . '). Exporte-le en qualité « écran » pour l’alléger.', array( 'status' => 413 ) );
		}
		if ( UPLOAD_ERR_OK !== $file['error'] ) {
			return new WP_Error( 'fc_upload', "L'envoi a échoué.", array( 'status' => 400 ) );
		}
		$head = (string) file_get_contents( $file['tmp_name'], false, null, 0, 5 ); // phpcs:ignore WordPress.WP.AlternativeFunctions
		if ( '%PDF-' !== $head ) {
			return new WP_Error( 'fc_bad_file', "Ce fichier n'est pas un PDF.", array( 'status' => 400 ) );
		}
		$title = trim( sanitize_text_field( (string) $req->get_param( 'title' ) ) );
		if ( '' === $title ) {
			$title = trim( preg_replace( '/\.pdf$/i', '', sanitize_text_field( (string) $file['name'] ) ) );
		}
		$title             = mb_substr( '' === $title ? 'Stratégie' : $title, 0, 120 );
		$file['name']      = 'document-' . strtolower( wp_generate_password( 20, false, false ) ) . '.pdf';
		$_FILES['fc_file'] = $file;

		require_once ABSPATH . 'wp-admin/includes/file.php';
		require_once ABSPATH . 'wp-admin/includes/media.php';
		require_once ABSPATH . 'wp-admin/includes/image.php';
		add_filter( 'fallback_intermediate_image_sizes', '__return_empty_array', 999 ); // pas d'aperçus d'images : envoi plus rapide
		$att = media_handle_upload(
			'fc_file',
			0,
			array(
				'post_title'  => $title,
				'post_status' => 'private',
			),
			array(
				'test_form' => false,
				'mimes'     => array( 'pdf' => 'application/pdf' ),
			)
		);
		remove_filter( 'fallback_intermediate_image_sizes', '__return_empty_array', 999 );
		if ( is_wp_error( $att ) ) {
			return new WP_Error( 'fc_upload', $att->get_error_message(), array( 'status' => 500 ) );
		}
		update_post_meta( $att, '_fc_doc', $c['feed']->id );

		$docs = (array) FC_DB::get_meta( $c['feed']->id, 'docs', array() );
		array_unshift(
			$docs,
			array(
				'id'    => (int) $att,
				'title' => $title,
				'at'    => (int) round( microtime( true ) * 1000 ),
			)
		);
		FC_DB::set_meta( $c['feed']->id, 'docs', $docs );
		return array(
			'docs'    => FC_DB::docs_js( $docs ),
			'version' => FC_DB::bump( $c['feed']->id ),
		);
	}

	/** Renommer ({title}) ou supprimer ({delete:true}) un document. */
	public static function update_doc( WP_REST_Request $req ) {
		$c = self::ctx( $req['feed'] );
		if ( is_wp_error( $c ) ) {
			return $c;
		}
		if ( ! $c['manage'] ) {
			return self::deny();
		}
		$p    = self::params( $req );
		$id   = (int) $req['doc'];
		$docs = (array) FC_DB::get_meta( $c['feed']->id, 'docs', array() );
		$out  = array();
		foreach ( $docs as $d ) {
			if ( (int) ( $d['id'] ?? 0 ) !== $id ) {
				$out[] = $d;
				continue;
			}
			if ( ! empty( $p['delete'] ) ) {
				FC_DB::delete_media( $id );
				continue;
			}
			$t = trim( sanitize_text_field( (string) ( $p['title'] ?? '' ) ) );
			if ( '' !== $t ) {
				$d['title'] = mb_substr( $t, 0, 120 );
			}
			$out[] = $d;
		}
		FC_DB::set_meta( $c['feed']->id, 'docs', $out );
		return array(
			'docs'    => FC_DB::docs_js( $out ),
			'version' => FC_DB::bump( $c['feed']->id ),
		);
	}

	/* ---------- statistiques du mois ---------- */

	public static function save_stats( WP_REST_Request $req ) {
		$c = self::ctx( $req['feed'] );
		if ( is_wp_error( $c ) ) {
			return $c;
		}
		if ( ! $c['manage'] ) {
			return self::deny();
		}
		$p     = self::params( $req );
		$month = (string) ( $p['month'] ?? '' );
		if ( ! preg_match( '/^\d{4}-(0[1-9]|1[0-2])$/', $month ) ) {
			return new WP_Error( 'fc_bad_month', 'Mois invalide.', array( 'status' => 400 ) );
		}
		$stats = FC_DB::get_meta( $c['feed']->id, 'stats', array() );
		$stats = is_array( $stats ) ? $stats : array();
		if ( ! empty( $p['delete'] ) ) {
			unset( $stats[ $month ] );
		} else {
			$entry  = array();
			$values = is_array( $p['values'] ?? null ) ? $p['values'] : array();
			foreach ( array_keys( FC_DB::METRICS ) as $k ) {
				$v = $values[ $k ] ?? '';
				if ( '' === $v || null === $v ) {
					continue;
				}
				$v = str_replace( array( ' ', "\u{202f}", "\u{a0}", ',' ), array( '', '', '', '.' ), (string) $v );
				if ( is_numeric( $v ) ) {
					$entry[ $k ] = 0 + $v;
				}
			}
			$note = mb_substr( trim( sanitize_textarea_field( (string) ( $p['note'] ?? '' ) ) ), 0, 3000 );
			if ( '' !== $note ) {
				$entry['note'] = $note;
			}
			// Bilan du mois : le mois prochain, et jusqu'à 3 posts à la une (posts de cet espace) avec ce qui a marché.
			$next = mb_substr( trim( sanitize_textarea_field( (string) ( $p['next'] ?? '' ) ) ), 0, 2000 );
			if ( '' !== $next ) {
				$entry['next'] = $next;
			}
			$top = array();
			foreach ( ( is_array( $p['top'] ?? null ) ? $p['top'] : array() ) as $t ) {
				$tid  = (int) ( is_array( $t ) ? ( $t['id'] ?? 0 ) : 0 );
				$tile = $tid ? FC_DB::tile( $tid ) : null;
				if ( ! $tile || (int) $tile->feed_id !== (int) $c['feed']->id || isset( $top[ $tid ] ) ) {
					continue;
				}
				$top[ $tid ] = array(
					'id'  => (string) $tid,
					'txt' => mb_substr( trim( sanitize_text_field( (string) ( $t['txt'] ?? '' ) ) ), 0, 120 ),
				);
				if ( count( $top ) >= 3 ) {
					break;
				}
			}
			if ( $top ) {
				$entry['top'] = array_values( $top );
			}
			// Un mois déjà publié le reste quand on corrige ses chiffres.
			if ( ! empty( $stats[ $month ]['pub'] ) ) {
				$entry['pub'] = $stats[ $month ]['pub'];
			}
			$stats[ $month ] = $entry;
		}
		ksort( $stats );
		FC_DB::set_meta( $c['feed']->id, 'stats', $stats );
		return array(
			'stats'   => (object) $stats,
			'version' => FC_DB::bump( $c['feed']->id ),
		);
	}

	/**
	 * Bilan du mois : le publier (le client le voit dans son espace), avec ou sans e-mail au client, ou retirer la publication.
	 * Paramètres : month, unpublish (bool), notify (bool, e-mail aux comptes clients de l'espace), copy (bool, copie à l'agence).
	 */
	public static function publish_stats( WP_REST_Request $req ) {
		$c = self::ctx( $req['feed'] );
		if ( is_wp_error( $c ) ) {
			return $c;
		}
		if ( ! $c['manage'] ) {
			return self::deny();
		}
		$p     = self::params( $req );
		$month = (string) ( $p['month'] ?? '' );
		$stats = FC_DB::get_meta( $c['feed']->id, 'stats', array() );
		$stats = is_array( $stats ) ? $stats : array();
		$entry = is_array( $stats[ $month ] ?? null ) ? $stats[ $month ] : null;
		if ( ! $entry || ! array_intersect_key( $entry, FC_DB::METRICS ) ) {
			return new WP_Error( 'fc_no_stats', 'Saisis d’abord les chiffres de ce mois, puis publie son bilan.', array( 'status' => 400 ) );
		}
		$out = array();
		if ( ! empty( $p['unpublish'] ) ) {
			unset( $stats[ $month ]['pub'] );
		} else {
			$pub  = is_array( $entry['pub'] ?? null ) ? $entry['pub'] : array();
			$user = wp_get_current_user();
			if ( empty( $pub['at'] ) ) {
				$pub['at'] = (int) round( microtime( true ) * 1000 );
				$pub['by'] = FC_DB::person_name( $user );
			}
			if ( ! empty( $p['notify'] ) ) {
				$mail = FC_Notify::bilan( $c['feed'], $month, $stats, ! empty( $p['copy'] ) );
				if ( $mail['sent'] ) {
					$pub['sent'] = $mail['sent'];
					$pub['mail'] = (int) round( microtime( true ) * 1000 );
				}
				$out['sent'] = $mail['sent'];
				if ( $mail['warn'] ) {
					$out['warn'] = $mail['warn'];
				}
			}
			$stats[ $month ]['pub'] = $pub;
		}
		FC_DB::set_meta( $c['feed']->id, 'stats', $stats );
		return array_merge(
			$out,
			array(
				'stats'   => (object) $stats,
				'version' => FC_DB::bump( $c['feed']->id ),
			)
		);
	}
}
