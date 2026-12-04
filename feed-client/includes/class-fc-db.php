<?php
/**
 * Stockage : 4 petites tables dédiées (feeds, accès clients, cases, validations).
 * Une seule requête par table suffit pour charger tout un feed : c'est ce qui rend la page rapide.
 */

defined( 'ABSPATH' ) || exit;

class FC_DB {

	const MAX_SUBJECT = 200;

	public static function t( $name ) {
		global $wpdb;
		return $wpdb->prefix . 'fc_' . $name;
	}

	public static function install() {
		global $wpdb;
		require_once ABSPATH . 'wp-admin/includes/upgrade.php';
		$c = $wpdb->get_charset_collate();

		dbDelta(
			array(
				'CREATE TABLE ' . self::t( 'feeds' ) . " (
  id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  name varchar(190) NOT NULL DEFAULT '',
  settings longtext NULL,
  version bigint(20) unsigned NOT NULL DEFAULT 1,
  created_at datetime NULL,
  PRIMARY KEY  (id)
) $c;",
				'CREATE TABLE ' . self::t( 'access' ) . " (
  feed_id bigint(20) unsigned NOT NULL,
  user_id bigint(20) unsigned NOT NULL,
  PRIMARY KEY  (feed_id,user_id),
  KEY user_id (user_id)
) $c;",
				'CREATE TABLE ' . self::t( 'tiles' ) . " (
  id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  feed_id bigint(20) unsigned NOT NULL,
  pos double NOT NULL DEFAULT 0,
  pdate varchar(10) NOT NULL DEFAULT '',
  subject varchar(255) NOT NULL DEFAULT '',
  kind varchar(10) NOT NULL DEFAULT 'feed',
  fmt varchar(10) NULL,
  folder text NULL,
  media_id bigint(20) unsigned NULL,
  media_type varchar(10) NULL,
  media_name varchar(255) NULL,
  PRIMARY KEY  (id),
  KEY feed_id (feed_id)
) $c;",
				'CREATE TABLE ' . self::t( 'reviews' ) . " (
  tile_id bigint(20) unsigned NOT NULL,
  validated tinyint(1) NOT NULL DEFAULT 0,
  changes tinyint(1) NOT NULL DEFAULT 0,
  remark text NULL,
  reviewed_at bigint(20) unsigned NOT NULL DEFAULT 0,
  by_user bigint(20) unsigned NULL,
  by_name varchar(190) NULL,
  PRIMARY KEY  (tile_id)
) $c;",
			)
		);
		update_option( 'fc_db_version', FC_DB_VERSION, false );
	}

	/* ---------- feeds ---------- */

	public static function default_settings() {
		return array(
			'color'         => '#2f5d62',
			'ratio'         => '3/4',
			'months'        => array(),
			'clientLabel'   => 'Géré côté client',
			'clientArrange' => true,
		);
	}

	public static function feed( $id ) {
		global $wpdb;
		$row = $wpdb->get_row( $wpdb->prepare( 'SELECT * FROM ' . self::t( 'feeds' ) . ' WHERE id = %d', $id ) );
		if ( ! $row ) {
			return null;
		}
		$s             = json_decode( (string) $row->settings, true );
		$row->settings = array_merge( self::default_settings(), is_array( $s ) ? $s : array() );
		$row->id       = (int) $row->id;
		$row->version  = (int) $row->version;
		return $row;
	}

	public static function feeds() {
		global $wpdb;
		return $wpdb->get_results( 'SELECT id, name FROM ' . self::t( 'feeds' ) . ' ORDER BY name ASC' );
	}

	/** Feeds visibles par un utilisateur : tous pour l'administration, sinon ceux qui lui sont attribués. */
	public static function feeds_for_user( $user_id ) {
		global $wpdb;
		if ( user_can( $user_id, 'fc_manage' ) ) {
			return self::feeds();
		}
		return $wpdb->get_results(
			$wpdb->prepare(
				'SELECT f.id, f.name FROM ' . self::t( 'feeds' ) . ' f INNER JOIN ' . self::t( 'access' ) . ' a ON a.feed_id = f.id WHERE a.user_id = %d ORDER BY f.name ASC',
				$user_id
			)
		);
	}

	public static function has_access( $feed_id, $user_id ) {
		global $wpdb;
		return (bool) $wpdb->get_var(
			$wpdb->prepare( 'SELECT 1 FROM ' . self::t( 'access' ) . ' WHERE feed_id = %d AND user_id = %d', $feed_id, $user_id )
		);
	}

	public static function create_feed( $name, $settings = array() ) {
		global $wpdb;
		$wpdb->insert(
			self::t( 'feeds' ),
			array(
				'name'       => $name,
				'settings'   => wp_json_encode( array_merge( self::default_settings(), $settings ) ),
				'version'    => 1,
				'created_at' => current_time( 'mysql', true ),
			)
		);
		return (int) $wpdb->insert_id;
	}

	public static function update_feed( $id, $fields ) {
		global $wpdb;
		if ( isset( $fields['settings'] ) ) {
			$fields['settings'] = wp_json_encode( $fields['settings'] );
		}
		$wpdb->update( self::t( 'feeds' ), $fields, array( 'id' => $id ) );
	}

	public static function delete_feed( $id ) {
		global $wpdb;
		$tiles = $wpdb->get_results( $wpdb->prepare( 'SELECT id, media_id FROM ' . self::t( 'tiles' ) . ' WHERE feed_id = %d', $id ) );
		foreach ( $tiles as $t ) {
			self::delete_tile( (int) $t->id, (int) $t->media_id );
		}
		$wpdb->delete( self::t( 'access' ), array( 'feed_id' => $id ) );
		$wpdb->delete( self::t( 'feeds' ), array( 'id' => $id ) );
	}

	/** Numéro de version du feed : chaque modification l'augmente de 1, ce qui permet aux pages ouvertes de savoir s'il faut se mettre à jour. */
	public static function version( $feed_id ) {
		global $wpdb;
		return (int) $wpdb->get_var( $wpdb->prepare( 'SELECT version FROM ' . self::t( 'feeds' ) . ' WHERE id = %d', $feed_id ) );
	}

	public static function bump( $feed_id ) {
		global $wpdb;
		$wpdb->query( $wpdb->prepare( 'UPDATE ' . self::t( 'feeds' ) . ' SET version = version + 1 WHERE id = %d', $feed_id ) );
		return self::version( $feed_id );
	}

	public static function access_users( $feed_id ) {
		global $wpdb;
		return array_map( 'intval', $wpdb->get_col( $wpdb->prepare( 'SELECT user_id FROM ' . self::t( 'access' ) . ' WHERE feed_id = %d', $feed_id ) ) );
	}

	public static function set_access_users( $feed_id, $user_ids ) {
		global $wpdb;
		$wpdb->delete( self::t( 'access' ), array( 'feed_id' => $feed_id ) );
		foreach ( array_unique( array_map( 'intval', $user_ids ) ) as $uid ) {
			if ( $uid > 0 ) {
				$wpdb->insert( self::t( 'access' ), array( 'feed_id' => $feed_id, 'user_id' => $uid ) );
			}
		}
	}

	/* ---------- cases ---------- */

	public static function tile( $id ) {
		global $wpdb;
		return $wpdb->get_row( $wpdb->prepare( 'SELECT * FROM ' . self::t( 'tiles' ) . ' WHERE id = %d', $id ) );
	}

	public static function insert_tile( $feed_id, $fields ) {
		global $wpdb;
		$fields['feed_id'] = $feed_id;
		$wpdb->insert( self::t( 'tiles' ), $fields );
		return (int) $wpdb->insert_id;
	}

	public static function update_tile( $id, $fields ) {
		global $wpdb;
		if ( $fields ) {
			$wpdb->update( self::t( 'tiles' ), $fields, array( 'id' => $id ) );
		}
	}

	public static function delete_tile( $id, $media_id = 0 ) {
		global $wpdb;
		$wpdb->delete( self::t( 'tiles' ), array( 'id' => $id ) );
		$wpdb->delete( self::t( 'reviews' ), array( 'tile_id' => $id ) );
		if ( $media_id ) {
			self::delete_media( $media_id );
		}
	}

	/** Supprime un visuel de la médiathèque, seulement s'il a été déposé par cet outil. */
	public static function delete_media( $attachment_id ) {
		if ( $attachment_id && get_post_meta( $attachment_id, '_fc_tile', true ) ) {
			wp_delete_attachment( $attachment_id, true );
		}
	}

	/* ---------- validations ---------- */

	public static function save_review( $tile_id, $fields ) {
		global $wpdb;
		$fields['tile_id'] = $tile_id;
		$wpdb->replace( self::t( 'reviews' ), $fields );
	}

	/* ---------- export vers la page ---------- */

	/** Tout le feed en 3 requêtes (+ 1 pour les visuels), au format attendu par la page. */
	public static function state( $feed ) {
		global $wpdb;
		$rows    = $wpdb->get_results( $wpdb->prepare( 'SELECT * FROM ' . self::t( 'tiles' ) . ' WHERE feed_id = %d ORDER BY pos ASC', $feed->id ) );
		$reviews = $wpdb->get_results(
			$wpdb->prepare(
				'SELECT r.* FROM ' . self::t( 'reviews' ) . ' r INNER JOIN ' . self::t( 'tiles' ) . ' t ON t.id = r.tile_id WHERE t.feed_id = %d',
				$feed->id
			)
		);
		$media_ids = array_filter( array_map( 'intval', wp_list_pluck( $rows, 'media_id' ) ) );
		if ( $media_ids ) {
			_prime_post_caches( $media_ids, false, true );
		}
		$out = array(
			'version'  => (int) $feed->version,
			'tiles'    => array_map( array( __CLASS__, 'tile_js' ), $rows ),
			'reviews'  => new stdClass(),
			'settings' => $feed->settings,
		);
		foreach ( $reviews as $r ) {
			$out['reviews']->{(string) $r->tile_id} = self::review_js( $r );
		}
		return $out;
	}

	public static function tile_js( $row ) {
		return array(
			'id'      => (string) $row->id,
			'pos'     => (float) $row->pos,
			'date'    => (string) $row->pdate,
			'subject' => (string) $row->subject,
			'kind'    => 'client' === $row->kind ? 'client' : 'feed',
			'format'  => $row->fmt ? (string) $row->fmt : null,
			'folder'  => $row->folder ? (string) $row->folder : null,
			'media'   => self::media_js( $row ),
		);
	}

	public static function media_js( $row ) {
		if ( empty( $row->media_id ) ) {
			return null;
		}
		$full = wp_get_attachment_image_src( (int) $row->media_id, 'full' );
		if ( ! $full ) {
			return null;
		}
		$thumb = wp_get_attachment_image_src( (int) $row->media_id, 'fc_grid' );
		return array(
			'id'    => (int) $row->media_id,
			'type'  => 'video' === $row->media_type ? 'video' : 'image',
			'name'  => (string) $row->media_name,
			'full'  => $full[0],
			'w'     => (int) $full[1],
			'h'     => (int) $full[2],
			'thumb' => $thumb ? $thumb[0] : $full[0],
			'tw'    => $thumb ? (int) $thumb[1] : (int) $full[1],
		);
	}

	public static function review_js( $r ) {
		return array(
			'validated' => (bool) $r->validated,
			'changes'   => (bool) $r->changes,
			'remark'    => (string) $r->remark,
			'at'        => (int) $r->reviewed_at,
			'byName'    => (string) $r->by_name,
		);
	}
}
