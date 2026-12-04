<?php
/**
 * Stockage : petites tables dédiées (espaces clients, accès, posts, validations, données de l'espace).
 * Tout un espace se charge en quelques requêtes : c'est ce qui rend la page rapide.
 *
 * Note : en base, un « espace client » s'appelle encore « feed » (table fc_feeds) pour rester compatible avec la version 1.
 */

defined( 'ABSPATH' ) || exit;

class FC_DB {

	const MAX_SUBJECT = 200;

	/** Onglets disponibles, dans l'ordre d'affichage par défaut. */
	const TABS = array(
		'questionnaire' => 'Questionnaire',
		'strategie'     => 'Stratégie',
		'calendrier'    => 'Calendrier',
		'feed'          => 'Feed à valider',
		'stats'         => 'Statistiques',
	);

	/** Types d'espace et leurs onglets par défaut. */
	const TYPES = array(
		'edition' => array(
			'label' => "Maison d'édition",
			'tabs'  => array( 'feed', 'calendrier' ),
		),
		'local'   => array(
			'label' => 'Client local',
			'tabs'  => array( 'questionnaire', 'strategie', 'calendrier', 'feed', 'stats' ),
		),
	);

	/** Indicateurs du mois (onglet Statistiques). */
	const METRICS = array(
		'followers'      => 'Abonnés',
		'reach'          => 'Comptes touchés',
		'views'          => 'Vues',
		'interactions'   => 'Interactions',
		'profile_visits' => 'Visites du profil',
		'link_clicks'    => 'Clics sur le lien',
		'posts'          => 'Publications',
	);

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
				'CREATE TABLE ' . self::t( 'meta' ) . " (
  feed_id bigint(20) unsigned NOT NULL,
  meta_key varchar(64) NOT NULL,
  meta_value longtext NULL,
  PRIMARY KEY  (feed_id,meta_key)
) $c;",
			)
		);
		update_option( 'fc_db_version', FC_DB_VERSION, false );
	}

	/* ---------- espaces ---------- */

	public static function default_settings() {
		return array(
			'type'          => 'edition',
			'tabs'          => null,
			'color'         => '#2f5d62',
			'ratio'         => '3/4',
			'months'        => array(),
			'clientLabel'   => 'Géré par le client',
			'clientArrange' => true,
		);
	}

	public static function type_of( $settings ) {
		return isset( self::TYPES[ $settings['type'] ?? '' ] ) ? $settings['type'] : 'edition';
	}

	/** Onglets actifs d'un espace : ceux choisis, sinon ceux du type. Toujours dans l'ordre de TABS. */
	public static function tabs_of( $settings ) {
		$type   = self::TYPES[ self::type_of( $settings ) ]['tabs'];
		$chosen = is_array( $settings['tabs'] ?? null ) && $settings['tabs'] ? $settings['tabs'] : $type;
		// Ordre : celui du type (le feed d'abord pour une maison d'édition), puis les autres onglets.
		$order = array_unique( array_merge( $type, array_keys( self::TABS ) ) );
		return array_values(
			array_filter(
				$order,
				function ( $t ) use ( $chosen ) {
					return in_array( $t, $chosen, true );
				}
			)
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
		return $wpdb->get_results( 'SELECT id, name, settings FROM ' . self::t( 'feeds' ) . ' ORDER BY name ASC' );
	}

	/** Espaces visibles par un utilisateur : tous pour l'administration, sinon ceux qui lui sont attribués. */
	public static function feeds_for_user( $user_id ) {
		global $wpdb;
		if ( user_can( $user_id, 'fc_manage' ) ) {
			return self::feeds();
		}
		return $wpdb->get_results(
			$wpdb->prepare(
				'SELECT f.id, f.name, f.settings FROM ' . self::t( 'feeds' ) . ' f INNER JOIN ' . self::t( 'access' ) . ' a ON a.feed_id = f.id WHERE a.user_id = %d ORDER BY f.name ASC',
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
		foreach ( (array) self::get_meta( $id, 'docs', array() ) as $d ) {
			self::delete_media( (int) ( $d['id'] ?? 0 ) );
		}
		$wpdb->delete( self::t( 'meta' ), array( 'feed_id' => $id ) );
		$wpdb->delete( self::t( 'access' ), array( 'feed_id' => $id ) );
		$wpdb->delete( self::t( 'feeds' ), array( 'id' => $id ) );
	}

	/** Numéro de version de l'espace : chaque modification l'augmente de 1, ce qui permet aux pages ouvertes de savoir s'il faut se mettre à jour. */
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

	/* ---------- données de l'espace (questionnaire, documents, statistiques) ---------- */

	public static function get_meta( $feed_id, $key, $default = null ) {
		global $wpdb;
		$v = $wpdb->get_var( $wpdb->prepare( 'SELECT meta_value FROM ' . self::t( 'meta' ) . ' WHERE feed_id = %d AND meta_key = %s', $feed_id, $key ) );
		if ( null === $v ) {
			return $default;
		}
		$d = json_decode( $v, true );
		return null === $d ? $default : $d;
	}

	public static function set_meta( $feed_id, $key, $value ) {
		global $wpdb;
		$wpdb->replace(
			self::t( 'meta' ),
			array(
				'feed_id'    => $feed_id,
				'meta_key'   => $key, // phpcs:ignore WordPress.DB.SlowDBQuery
				'meta_value' => wp_json_encode( $value ), // phpcs:ignore WordPress.DB.SlowDBQuery
			)
		);
	}

	public static function all_meta( $feed_id ) {
		global $wpdb;
		$out = array();
		foreach ( $wpdb->get_results( $wpdb->prepare( 'SELECT meta_key, meta_value FROM ' . self::t( 'meta' ) . ' WHERE feed_id = %d', $feed_id ) ) as $r ) {
			$out[ $r->meta_key ] = json_decode( $r->meta_value, true );
		}
		return $out;
	}

	/* ---------- questionnaire ---------- */

	public static function default_questionnaire() {
		return "# Votre activité
Présentez votre établissement en quelques lignes : que proposez-vous, depuis quand, où ?
Qu'est-ce qui vous rend unique par rapport aux autres adresses ?
Quels sont vos produits, plats ou services phares ?
# Vos clients
Qui sont vos clients aujourd'hui (âge, habitudes, d'où viennent-ils) ?
Qui aimeriez-vous attirer davantage ?
# Vos objectifs
Qu'attendez-vous des réseaux sociaux dans les 6 prochains mois ?
Avez-vous des temps forts à venir (ouverture, événements, saisons, nouveautés) ?
# Votre image
Quels mots décrivent le mieux l'ambiance de votre établissement ?
Quels comptes Instagram aimez-vous (concurrents ou sources d'inspiration) ?
Y a-t-il des choses à éviter absolument (sujets, couleurs, ton) ?
# En pratique
Vos comptes actuels (Instagram, Facebook, TikTok, fiche Google) et qui y a accès ?
Qui sera notre interlocuteur au quotidien, et comment préférez-vous être contacté ?
Avez-vous déjà des photos, vidéos, un logo ou une charte graphique ? Où les trouver ?";
	}

	/** Transforme le texte du questionnaire (« # Rubrique » puis une question par ligne) en rubriques et questions. */
	public static function questionnaire_def() {
		$text     = (string) get_option( 'fc_questionnaire', self::default_questionnaire() );
		$sections = array();
		$cur      = null;
		foreach ( preg_split( '/\r\n|\r|\n/', $text ) as $line ) {
			$line = trim( $line );
			if ( '' === $line ) {
				continue;
			}
			if ( '#' === $line[0] ) {
				if ( $cur ) {
					$sections[] = $cur;
				}
				$cur = array(
					'title'     => trim( ltrim( $line, '#' ) ),
					'questions' => array(),
				);
				continue;
			}
			if ( ! $cur ) {
				$cur = array(
					'title'     => '',
					'questions' => array(),
				);
			}
			$cur['questions'][] = array(
				'id'    => 'q' . substr( md5( $line ), 0, 10 ),
				'label' => $line,
			);
		}
		if ( $cur ) {
			$sections[] = $cur;
		}
		return $sections;
	}

	public static function questionnaire_js( $stored ) {
		$stored = is_array( $stored ) ? $stored : array();
		return array(
			'sections'    => self::questionnaire_def(),
			'answers'     => (object) ( $stored['answers'] ?? array() ),
			'labels'      => (object) ( $stored['labels'] ?? array() ),
			'status'      => ( $stored['status'] ?? '' ) === 'submitted' ? 'submitted' : 'draft',
			'submittedAt' => (int) ( $stored['submittedAt'] ?? 0 ),
			'updatedAt'   => (int) ( $stored['updatedAt'] ?? 0 ),
			'byName'      => (string) ( $stored['byName'] ?? '' ),
		);
	}

	/* ---------- documents (stratégie) ---------- */

	public static function docs_js( $docs ) {
		$out = array();
		foreach ( (array) $docs as $d ) {
			$url = wp_get_attachment_url( (int) ( $d['id'] ?? 0 ) );
			if ( ! $url ) {
				continue;
			}
			$file  = get_attached_file( (int) $d['id'] );
			$out[] = array(
				'id'    => (int) $d['id'],
				'title' => (string) ( $d['title'] ?? 'Document' ),
				'at'    => (int) ( $d['at'] ?? 0 ),
				'url'   => $url,
				'size'  => $file && file_exists( $file ) ? (int) filesize( $file ) : 0,
			);
		}
		return $out;
	}

	/* ---------- posts ---------- */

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

	/** Supprime un fichier de la médiathèque, seulement s'il a été déposé par cet outil. */
	public static function delete_media( $attachment_id ) {
		if ( $attachment_id && ( get_post_meta( $attachment_id, '_fc_tile', true ) || get_post_meta( $attachment_id, '_fc_doc', true ) ) ) {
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

	/** Tout l'espace en quelques requêtes, au format attendu par la page. */
	public static function state( $feed ) {
		global $wpdb;
		$rows    = $wpdb->get_results( $wpdb->prepare( 'SELECT * FROM ' . self::t( 'tiles' ) . ' WHERE feed_id = %d ORDER BY pos ASC', $feed->id ) );
		$reviews = $wpdb->get_results(
			$wpdb->prepare(
				'SELECT r.* FROM ' . self::t( 'reviews' ) . ' r INNER JOIN ' . self::t( 'tiles' ) . ' t ON t.id = r.tile_id WHERE t.feed_id = %d',
				$feed->id
			)
		);
		$meta      = self::all_meta( $feed->id );
		$media_ids = array_filter( array_map( 'intval', wp_list_pluck( $rows, 'media_id' ) ) );
		foreach ( (array) ( $meta['docs'] ?? array() ) as $d ) {
			$media_ids[] = (int) ( $d['id'] ?? 0 );
		}
		$media_ids = array_filter( $media_ids );
		if ( $media_ids ) {
			_prime_post_caches( $media_ids, false, true );
		}
		$tabs = self::tabs_of( $feed->settings );
		$out  = array(
			'version'       => (int) $feed->version,
			'space'         => array(
				'type' => self::type_of( $feed->settings ),
				'tabs' => $tabs,
			),
			'tiles'         => array_map( array( __CLASS__, 'tile_js' ), $rows ),
			'reviews'       => new stdClass(),
			'settings'      => $feed->settings,
			'questionnaire' => in_array( 'questionnaire', $tabs, true ) ? self::questionnaire_js( $meta['questionnaire'] ?? null ) : null,
			'docs'          => self::docs_js( $meta['docs'] ?? array() ),
			'stats'         => (object) ( is_array( $meta['stats'] ?? null ) ? $meta['stats'] : array() ),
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
