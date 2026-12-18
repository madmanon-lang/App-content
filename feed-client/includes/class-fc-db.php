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
		'stories'       => 'Stories',
		'stats'         => 'Statistiques',
	);

	/** Types d'espace et leurs onglets par défaut. */
	const TYPES = array(
		'edition' => array(
			'label' => "Maison d'édition",
			'tabs'  => array( 'feed', 'stories', 'calendrier' ),
		),
		'local'   => array(
			'label' => 'Client local',
			'tabs'  => array( 'questionnaire', 'strategie', 'calendrier', 'feed', 'stories', 'stats' ),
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
  caption text NULL,
  sched text NULL,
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
				'CREATE TABLE ' . self::t( 'slides' ) . " (
  id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  tile_id bigint(20) unsigned NOT NULL,
  pos double NOT NULL DEFAULT 0,
  att_id bigint(20) unsigned NOT NULL,
  poster_id bigint(20) unsigned NULL,
  type varchar(10) NOT NULL DEFAULT 'image',
  name varchar(255) NULL,
  stickers longtext NULL,
  PRIMARY KEY  (id),
  KEY tile_id (tile_id)
) $c;",
				'CREATE TABLE ' . self::t( 'comments' ) . " (
  id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  tile_id bigint(20) unsigned NOT NULL,
  user_id bigint(20) unsigned NULL,
  author varchar(190) NOT NULL DEFAULT '',
  role varchar(10) NOT NULL DEFAULT 'client',
  body text NULL,
  created_at bigint(20) unsigned NOT NULL DEFAULT 0,
  PRIMARY KEY  (id),
  KEY tile_id (tile_id)
) $c;",
			)
		);
		$before = (int) get_option( 'fc_db_version' );
		if ( $before < 3 ) {
			self::migrate_slides();
		}
		if ( $before < 4 ) {
			self::migrate_comments();
			self::make_files_private();
		}
		if ( $before && $before < 5 ) {
			self::add_stories_tab();
		}
		update_option( 'fc_db_version', FC_DB_VERSION, false );
	}

	/**
	 * Version 5 : l'onglet Stories s'ajoute aux espaces dont les onglets ont été choisis à la main (juste après le feed).
	 * Le client ne le voit qu'à partir de la première story ajoutée.
	 */
	private static function add_stories_tab() {
		foreach ( self::feeds() as $f ) {
			$s = json_decode( (string) $f->settings, true );
			if ( ! is_array( $s ) || ! is_array( $s['tabs'] ?? null ) || ! $s['tabs'] || in_array( 'stories', $s['tabs'], true ) || ! in_array( 'feed', $s['tabs'], true ) ) {
				continue;
			}
			array_splice( $s['tabs'], array_search( 'feed', $s['tabs'], true ) + 1, 0, array( 'stories' ) );
			self::update_feed( (int) $f->id, array( 'settings' => $s ) );
		}
	}

	/** Version 4 : les fichiers des espaces clients sortent de l'API publique des médias. */
	private static function make_files_private() {
		global $wpdb;
		$wpdb->query(
			"UPDATE {$wpdb->posts} SET post_status = 'private' WHERE post_type = 'attachment' AND ID IN (SELECT post_id FROM {$wpdb->postmeta} WHERE meta_key IN ('_fc_tile', '_fc_doc'))"
		);
		wp_cache_flush();
	}

	/** Version 4 : la remarque unique d'un post devient le premier commentaire de sa discussion. */
	private static function migrate_comments() {
		global $wpdb;
		$rows = $wpdb->get_results( 'SELECT * FROM ' . self::t( 'reviews' ) . " WHERE remark IS NOT NULL AND remark <> ''" );
		foreach ( $rows as $r ) {
			$uid = (int) $r->by_user;
			self::add_comment(
				(int) $r->tile_id,
				array(
					'user_id'    => $uid ? $uid : null,
					'author'     => $r->by_name ? $r->by_name : 'Client',
					'role'       => $uid && user_can( $uid, 'fc_manage' ) ? 'agency' : 'client',
					'body'       => wp_specialchars_decode( $r->remark, ENT_QUOTES ),
					'created_at' => (int) $r->reviewed_at,
				)
			);
			$wpdb->update( self::t( 'reviews' ), array( 'remark' => '' ), array( 'tile_id' => (int) $r->tile_id ) );
		}
	}

	/** Version 3 : le visuel unique d'un post devient le premier visuel de sa liste (carrousel). */
	private static function migrate_slides() {
		global $wpdb;
		$rows = $wpdb->get_results( 'SELECT id, media_id, media_name FROM ' . self::t( 'tiles' ) . ' WHERE media_id > 0' );
		foreach ( $rows as $r ) {
			$has = $wpdb->get_var( $wpdb->prepare( 'SELECT COUNT(*) FROM ' . self::t( 'slides' ) . ' WHERE tile_id = %d', $r->id ) );
			if ( ! $has ) {
				// Les anciennes vidéos n'avaient qu'une image extraite : elle devient une image.
				self::add_slide(
					(int) $r->id,
					array(
						'att_id' => (int) $r->media_id,
						'type'   => 'image',
						'name'   => $r->media_name,
					)
				);
			}
		}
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

	/**
	 * Supprime un post, ses visuels, sa validation et ses commentaires.
	 * S'il était programmé dans Metricool et pas encore publié, il y est retiré aussi.
	 * Renvoie l'erreur de Metricool si ce retrait a échoué (le post est supprimé quand même).
	 */
	public static function delete_tile( $id, $media_id = 0 ) {
		global $wpdb;
		$row  = self::tile( $id );
		$gone = $row ? FC_Metricool::cancel( $row ) : null;
		foreach ( self::slides_of( $id ) as $s ) {
			self::delete_slide( $s );
		}
		$wpdb->delete( self::t( 'tiles' ), array( 'id' => $id ) );
		$wpdb->delete( self::t( 'reviews' ), array( 'tile_id' => $id ) );
		$wpdb->delete( self::t( 'comments' ), array( 'tile_id' => $id ) );
		if ( $media_id ) {
			self::delete_media( $media_id ); // sans effet si le fichier a déjà été supprimé avec les visuels
		}
		return is_wp_error( $gone ) ? $gone : null;
	}

	/* ---------- commentaires : une discussion par post, entre l'agence et le client ---------- */

	public static function add_comment( $tile_id, $fields ) {
		global $wpdb;
		$fields['tile_id'] = $tile_id;
		$wpdb->insert( self::t( 'comments' ), $fields );
		return (int) $wpdb->insert_id;
	}

	public static function comment( $id ) {
		global $wpdb;
		return $wpdb->get_row( $wpdb->prepare( 'SELECT * FROM ' . self::t( 'comments' ) . ' WHERE id = %d', $id ) );
	}

	public static function delete_comment( $id ) {
		global $wpdb;
		$wpdb->delete( self::t( 'comments' ), array( 'id' => (int) $id ) );
	}

	/** Tous les commentaires d'un espace, du plus ancien au plus récent, rangés par post. */
	public static function comments_by_tile( $feed_id ) {
		global $wpdb;
		$rows = $wpdb->get_results(
			$wpdb->prepare(
				'SELECT c.* FROM ' . self::t( 'comments' ) . ' c INNER JOIN ' . self::t( 'tiles' ) . ' t ON t.id = c.tile_id WHERE t.feed_id = %d ORDER BY c.created_at ASC, c.id ASC',
				$feed_id
			)
		);
		$out = array();
		foreach ( $rows as $r ) {
			$out[ (string) $r->tile_id ][] = self::comment_js( $r );
		}
		return $out;
	}

	/** Nom court de l'agence, affiché à côté de ses commentaires (le nom du site, sans son slogan). */
	public static function agency_label() {
		$name = trim( (string) preg_split( '/\s+[–—|:-]\s+/u', wp_specialchars_decode( get_bloginfo( 'name' ), ENT_QUOTES ) )[0] );
		return '' === $name ? 'Agence' : mb_substr( $name, 0, 30 );
	}

	/** Nom affiché d'un utilisateur : prénom et nom, sinon son nom public. */
	public static function person_name( $user ) {
		if ( ! $user || ! $user->exists() ) {
			return '';
		}
		$full = trim( $user->first_name . ' ' . $user->last_name );
		return mb_substr( '' !== $full ? $full : $user->display_name, 0, 190 );
	}

	public static function comment_js( $r ) {
		$uid = get_current_user_id();
		$own = $uid && (int) $r->user_id === $uid;
		return array(
			'id'     => (string) $r->id,
			'by'     => (string) $r->author,
			'role'   => 'agency' === $r->role ? 'agency' : 'client',
			'body'   => (string) $r->body,
			'at'     => (int) $r->created_at,
			'own'    => $own,
			'canDel' => $own || current_user_can( 'fc_manage' ),
		);
	}

	/* ---------- visuels d'un post : une image, un carrousel ou une vidéo ---------- */

	public static function slides_of( $tile_id ) {
		global $wpdb;
		return $wpdb->get_results( $wpdb->prepare( 'SELECT * FROM ' . self::t( 'slides' ) . ' WHERE tile_id = %d ORDER BY pos ASC, id ASC', $tile_id ) );
	}

	/** Tous les visuels d'un espace, rangés par post. */
	public static function slides_by_tile( $feed_id ) {
		global $wpdb;
		$rows = $wpdb->get_results(
			$wpdb->prepare(
				'SELECT s.* FROM ' . self::t( 'slides' ) . ' s INNER JOIN ' . self::t( 'tiles' ) . ' t ON t.id = s.tile_id WHERE t.feed_id = %d ORDER BY s.pos ASC, s.id ASC',
				$feed_id
			)
		);
		$out = array();
		foreach ( $rows as $r ) {
			$out[ (int) $r->tile_id ][] = $r;
		}
		return $out;
	}

	public static function slide( $id ) {
		global $wpdb;
		return $wpdb->get_row( $wpdb->prepare( 'SELECT * FROM ' . self::t( 'slides' ) . ' WHERE id = %d', $id ) );
	}

	/** Ajoute un visuel, à la fin de la liste sauf si une position est donnée. */
	public static function add_slide( $tile_id, $fields ) {
		global $wpdb;
		if ( ! isset( $fields['pos'] ) ) {
			$max           = $wpdb->get_var( $wpdb->prepare( 'SELECT MAX(pos) FROM ' . self::t( 'slides' ) . ' WHERE tile_id = %d', $tile_id ) );
			$fields['pos'] = null === $max ? 0 : (float) $max + 1;
		}
		$fields['tile_id'] = $tile_id;
		$wpdb->insert( self::t( 'slides' ), $fields );
		return (int) $wpdb->insert_id;
	}

	/**
	 * Retire un visuel d'un post. Quand c'est un client ($by_client = son identifiant), seuls les fichiers
	 * qu'il a lui-même envoyés sont supprimés : ceux de l'agence restent dans la médiathèque.
	 */
	public static function delete_slide( $slide, $by_client = 0 ) {
		global $wpdb;
		$wpdb->delete( self::t( 'slides' ), array( 'id' => (int) $slide->id ) );
		foreach ( array( (int) $slide->att_id, (int) $slide->poster_id ) as $att ) {
			if ( ! $att ) {
				continue;
			}
			if ( $by_client && (int) get_post_field( 'post_author', $att ) !== (int) $by_client ) {
				update_post_meta( $att, '_fc_removed_by', (int) $by_client );
				continue;
			}
			self::delete_media( $att );
		}
	}

	public static function order_slides( $tile_id, $ids ) {
		global $wpdb;
		foreach ( array_values( $ids ) as $i => $sid ) {
			$wpdb->update(
				self::t( 'slides' ),
				array( 'pos' => $i ),
				array(
					'id'      => (int) $sid,
					'tile_id' => (int) $tile_id,
				)
			);
		}
	}

	/**
	 * Après un changement de visuels : le premier sert de couverture dans la grille,
	 * et le format se déduit du contenu s'il n'a pas été choisi (plusieurs visuels : carrousel ; une vidéo : reel).
	 */
	public static function sync_cover( $tile_id ) {
		$tile = self::tile( $tile_id );
		if ( ! $tile ) {
			return;
		}
		$slides = self::slides_of( $tile_id );
		$first  = $slides ? $slides[0] : null;
		$fields = array(
			'media_id'   => $first ? (int) ( $first->poster_id ? $first->poster_id : $first->att_id ) : null,
			'media_type' => $first ? $first->type : null,
			'media_name' => $first ? $first->name : null,
		);
		$fmt = $tile->fmt;
		if ( 'story' === $tile->kind ) {
			$fields['fmt'] = null; // une story n'a pas de format de post : ses écrans forment une séquence.
		} elseif ( count( $slides ) > 1 && ( ! $fmt || 'single' === $fmt ) ) {
			$fields['fmt'] = 'carousel';
		} elseif ( 1 === count( $slides ) && ! $fmt && 'video' === $first->type ) {
			$fields['fmt'] = 'reel';
		}
		self::update_tile( (int) $tile_id, $fields );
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

	public static function review( $tile_id ) {
		global $wpdb;
		return $wpdb->get_row( $wpdb->prepare( 'SELECT * FROM ' . self::t( 'reviews' ) . ' WHERE tile_id = %d', $tile_id ) );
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
		$slides    = self::slides_by_tile( $feed->id );
		$media_ids = array();
		foreach ( $slides as $list ) {
			foreach ( $list as $s ) {
				$media_ids[] = (int) $s->att_id;
				$media_ids[] = (int) $s->poster_id;
			}
		}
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
			'tiles'         => array_map(
				function ( $row ) use ( $slides ) {
					return self::tile_js( $row, $slides[ (int) $row->id ] ?? array() );
				},
				$rows
			),
			'reviews'       => new stdClass(),
			'comments'      => (object) self::comments_by_tile( $feed->id ),
			'settings'      => $feed->settings,
			'questionnaire' => in_array( 'questionnaire', $tabs, true ) ? self::questionnaire_js( $meta['questionnaire'] ?? null ) : null,
			// Un onglet masqué n'envoie pas ses données (ni dans la page, ni dans les mises à jour).
			'docs'          => in_array( 'strategie', $tabs, true ) ? self::docs_js( $meta['docs'] ?? array() ) : array(),
			'stats'         => self::stats_js( in_array( 'stats', $tabs, true ) ? ( $meta['stats'] ?? null ) : null ),
		);
		foreach ( $reviews as $r ) {
			$out['reviews']->{(string) $r->tile_id} = self::review_js( $r );
		}
		return $out;
	}

	/**
	 * Statistiques du mois pour la page. Le client voit les chiffres et le mot de l'agence dès qu'ils sont enregistrés,
	 * mais le reste du bilan (mois prochain, posts à la une) seulement une fois le bilan publié.
	 */
	public static function stats_js( $stats ) {
		$stats = is_array( $stats ) ? $stats : array();
		if ( ! current_user_can( 'fc_manage' ) ) {
			foreach ( $stats as $k => $e ) {
				if ( ! is_array( $e ) ) {
					continue;
				}
				if ( empty( $e['pub'] ) ) {
					unset( $stats[ $k ]['next'], $stats[ $k ]['top'] );
				} else {
					$stats[ $k ]['pub'] = array( 'at' => (int) ( $e['pub']['at'] ?? 0 ) ); // ni l'auteur ni les envois
				}
			}
		}
		return (object) $stats;
	}

	/** Un post pour la page. $slides : ses visuels s'ils sont déjà chargés (sinon une requête). */
	public static function tile_js( $row, $slides = null ) {
		if ( null === $slides ) {
			$slides = self::slides_of( (int) $row->id );
		}
		$list = array_values( array_filter( array_map( array( __CLASS__, 'slide_js' ), $slides ) ) );
		$out  = array(
			'id'      => (string) $row->id,
			'pos'     => (float) $row->pos,
			'date'    => (string) $row->pdate,
			'subject' => (string) $row->subject,
			'kind'    => in_array( $row->kind, array( 'client', 'story' ), true ) ? (string) $row->kind : 'feed',
			'format'  => $row->fmt ? (string) $row->fmt : null,
			'folder'  => $row->folder ? (string) $row->folder : null,
			'media'   => $list ? $list[0] : null, // couverture : le premier visuel
			'slides'  => $list,
			'caption' => (string) ( $row->caption ?? '' ),
		);
		// La programmation Metricool n'est envoyée qu'à l'agence.
		if ( current_user_can( 'fc_manage' ) ) {
			$out['sched'] = FC_Metricool::sched_js( $row, $slides );
		}
		return $out;
	}

	/** Un visuel : l'image (ou l'image de couverture d'une vidéo) et, pour une vidéo, l'adresse du fichier. */
	public static function slide_js( $s ) {
		$video = 'video' === $s->type;
		$img   = $video ? (int) $s->poster_id : (int) $s->att_id;
		$full  = $img ? wp_get_attachment_image_src( $img, 'full' ) : false;
		if ( ! $full ) {
			return null;
		}
		$thumb = wp_get_attachment_image_src( $img, 'fc_grid' );
		$out   = array(
			'id'    => (string) $s->id,
			'type'  => $video ? 'video' : 'image',
			'name'  => (string) $s->name,
			'full'  => $full[0],
			'w'     => (int) $full[1],
			'h'     => (int) $full[2],
			'thumb' => $thumb ? $thumb[0] : $full[0],
			'tw'    => $thumb ? (int) $thumb[1] : (int) $full[1],
		);
		if ( $video ) {
			$url = wp_get_attachment_url( (int) $s->att_id );
			if ( ! $url ) {
				return null;
			}
			$out['video'] = $url;
		}
		// Stickers de l'écran d'une story (Storrito) : le client les voit aussi, pour valider la story entière.
		$stk = FC_Storrito::stickers_of( $s );
		if ( $stk ) {
			$out['stk'] = $stk;
		}
		return $out;
	}

	public static function set_stickers( $slide_id, $stk ) {
		global $wpdb;
		$wpdb->update( self::t( 'slides' ), array( 'stickers' => $stk ? wp_json_encode( $stk, JSON_UNESCAPED_UNICODE ) : null ), array( 'id' => (int) $slide_id ) );
	}

	public static function review_js( $r ) {
		return array(
			'validated' => (bool) $r->validated,
			'changes'   => (bool) $r->changes,
			'at'        => (int) $r->reviewed_at,
			'byName'    => (string) $r->by_name,
		);
	}
}
