<?php
/**
 * Administration : menu « Espace client » pour créer les espaces clients (maison d'édition ou client local),
 * choisir leurs onglets et qui y a accès, régler les notifications, le questionnaire et la page.
 */

defined( 'ABSPATH' ) || exit;

class FC_Admin {

	const SLUG = 'feed-client';

	public static function init() {
		add_action( 'admin_menu', array( __CLASS__, 'menu' ) );
		add_action( 'admin_enqueue_scripts', array( __CLASS__, 'assets' ) );
		add_action( 'admin_post_fc_create_feed', array( __CLASS__, 'create_feed' ) );
		add_action( 'admin_post_fc_save_feed', array( __CLASS__, 'save_feed' ) );
		add_action( 'admin_post_fc_delete_feed', array( __CLASS__, 'delete_feed' ) );
		add_action( 'admin_post_fc_settings', array( __CLASS__, 'save_settings' ) );
		add_filter( 'plugin_action_links_' . plugin_basename( FC_FILE ), array( __CLASS__, 'action_links' ) );
	}

	public static function url( $args = array() ) {
		return add_query_arg( array_merge( array( 'page' => self::SLUG ), $args ), admin_url( 'admin.php' ) );
	}

	public static function action_links( $links ) {
		array_unshift( $links, '<a href="' . esc_url( self::url() ) . '">Espaces clients</a>' );
		return $links;
	}

	public static function menu() {
		add_menu_page( 'Espace client', 'Espace client', 'fc_manage', self::SLUG, array( __CLASS__, 'page' ), 'dashicons-format-gallery', 26 );
	}

	public static function assets( $hook ) {
		if ( 'toplevel_page_' . self::SLUG !== $hook ) {
			return;
		}
		wp_enqueue_script( 'fc-admin', FC_URL . 'assets/admin.js', array(), FC_VERSION, true );
		wp_localize_script(
			'fc-admin',
			'FC_ADMIN',
			array(
				'rest'  => esc_url_raw( rest_url( FC_REST::NS . '/' ) ),
				'nonce' => wp_create_nonce( 'wp_rest' ),
				'types' => array_map(
					function ( $t ) {
						return $t['tabs'];
					},
					FC_DB::TYPES
				),
			)
		);
	}

	/* ---------- actions ---------- */

	private static function guard( $action ) {
		if ( ! current_user_can( 'fc_manage' ) ) {
			wp_die( 'Accès refusé.', 403 );
		}
		check_admin_referer( $action );
	}

	private static function posted_type() {
		$t = sanitize_key( wp_unslash( $_POST['type'] ?? '' ) ); // phpcs:ignore WordPress.Security.NonceVerification
		return isset( FC_DB::TYPES[ $t ] ) ? $t : 'edition';
	}

	public static function create_feed() {
		self::guard( 'fc_create_feed' );
		$name  = sanitize_text_field( wp_unslash( $_POST['name'] ?? '' ) );
		$label = sanitize_text_field( wp_unslash( $_POST['client_label'] ?? '' ) );
		$s     = array( 'type' => self::posted_type() );
		if ( $label ) {
			$s['clientLabel'] = mb_substr( $label, 0, 60 );
		}
		$id = FC_DB::create_feed( $name ? $name : 'Nouveau client', $s );
		wp_safe_redirect( self::url( array( 'edit' => $id, 'msg' => 'created' ) ) );
		exit;
	}

	public static function save_feed() {
		self::guard( 'fc_save_feed' );
		$id   = absint( $_POST['feed'] ?? 0 );
		$feed = FC_DB::feed( $id );
		if ( ! $feed ) {
			wp_die( "Cet espace n'existe plus." );
		}
		$name  = sanitize_text_field( wp_unslash( $_POST['name'] ?? '' ) );
		$label = sanitize_text_field( wp_unslash( $_POST['client_label'] ?? '' ) );
		$s     = $feed->settings;
		if ( $label ) {
			$s['clientLabel'] = mb_substr( $label, 0, 60 );
		}
		$s['type']          = self::posted_type();
		$tabs               = array_map( 'sanitize_key', (array) wp_unslash( $_POST['tabs'] ?? array() ) );
		$tabs               = array_values( array_intersect( array_keys( FC_DB::TABS ), $tabs ) );
		$s['tabs']          = $tabs ? $tabs : null;
		$s['clientArrange'] = ! empty( $_POST['client_arrange'] );
		FC_DB::update_feed(
			$id,
			array(
				'name'     => $name ? $name : $feed->name,
				'settings' => $s,
			)
		);
		FC_DB::set_access_users( $id, array_map( 'absint', (array) wp_unslash( $_POST['users'] ?? array() ) ) );
		if ( isset( $_POST['mc_blog'] ) ) {
			$blog  = absint( preg_replace( '/\D/', '', (string) wp_unslash( $_POST['mc_blog'] ) ) );
			$old   = FC_Metricool::conf( $id );
			$label = $blog && $blog === $old['blog'] ? $old['label'] : '';
			$nets  = null;
			$list  = $blog ? FC_Metricool::brands() : array();
			if ( ! is_wp_error( $list ) ) {
				foreach ( $list as $b ) {
					if ( $b['id'] === $blog ) {
						$label = $b['label'];
						$nets  = $b['nets'];
					}
				}
			}
			FC_Metricool::save_conf( $id, $blog, $label, sanitize_text_field( wp_unslash( $_POST['mc_time'] ?? '' ) ), $nets );
			// Réseaux cochés d'office : seulement s'ils concernent la marque déjà enregistrée (ils sont affichés pour elle).
			if ( $blog && $blog === $old['blog'] && ! empty( $_POST['mc_pick_on'] ) ) {
				$pick = array_map( 'sanitize_key', array_filter( (array) wp_unslash( $_POST['mc_pick'] ?? array() ), 'is_string' ) );
				FC_Metricool::save_pick( $id, 'post', $pick ? $pick : null );
			}
		}
		if ( isset( $_POST['st_user'] ) ) {
			FC_Storrito::save_conf(
				$id,
				sanitize_text_field( wp_unslash( $_POST['st_user'] ) ),
				sanitize_text_field( wp_unslash( $_POST['st_time'] ?? '' ) ),
				isset( $_POST['st_fb_on'] ) ? ! empty( $_POST['st_fb'] ) : null
			);
		}
		FC_DB::bump( $id );
		wp_safe_redirect( self::url( array( 'edit' => $id, 'msg' => 'saved' ) ) );
		exit;
	}

	public static function delete_feed() {
		self::guard( 'fc_delete_feed' );
		$id = absint( $_POST['feed'] ?? 0 );
		if ( empty( $_POST['confirm'] ) ) {
			wp_safe_redirect( self::url( array( 'edit' => $id, 'msg' => 'confirm' ) ) );
			exit;
		}
		FC_DB::delete_feed( $id );
		wp_safe_redirect( self::url( array( 'msg' => 'deleted' ) ) );
		exit;
	}

	public static function save_settings() {
		self::guard( 'fc_settings' );
		update_option( 'fc_page_id', absint( $_POST['fc_page_id'] ?? 0 ) );
		update_option( 'fc_fullscreen', empty( $_POST['fc_fullscreen'] ) ? 0 : 1 );
		update_option( 'fc_notify', empty( $_POST['fc_notify'] ) ? 0 : 1 );
		$mail = sanitize_email( wp_unslash( $_POST['fc_notify_email'] ?? '' ) );
		update_option( 'fc_notify_email', $mail ? $mail : get_option( 'admin_email' ) );
		update_option( 'fc_logo', esc_url_raw( wp_unslash( $_POST['fc_logo'] ?? '' ) ) );
		// Metricool : l'identifiant du compte, et le jeton (un champ vide garde le jeton enregistré).
		update_option( 'fc_mc_user', absint( preg_replace( '/\D/', '', (string) wp_unslash( $_POST['fc_mc_user'] ?? '' ) ) ) );
		$token = trim( sanitize_text_field( wp_unslash( $_POST['fc_mc_token'] ?? '' ) ) );
		if ( ! empty( $_POST['fc_mc_forget'] ) ) {
			delete_option( 'fc_mc_token' );
		} elseif ( '' !== $token ) {
			update_option( 'fc_mc_token', $token, false );
		}
		// Storrito : l'adresse de l'API (une adresse qui n'est pas celle de Storrito est refusée) et le jeton.
		$st_msg = '';
		if ( isset( $_POST['fc_st_base'] ) ) {
			$base = FC_Storrito::clean_base( wp_unslash( $_POST['fc_st_base'] ) );
			if ( null === $base ) {
				$st_msg = 'st_base';
			} else {
				update_option( 'fc_st_base', $base, false );
			}
			$st_token = trim( sanitize_text_field( wp_unslash( $_POST['fc_st_token'] ?? '' ) ) );
			if ( ! empty( $_POST['fc_st_forget'] ) ) {
				delete_option( 'fc_st_token' );
			} elseif ( '' !== $st_token ) {
				update_option( 'fc_st_token', $st_token, false );
			}
		}
		$q = trim( sanitize_textarea_field( wp_unslash( $_POST['fc_questionnaire'] ?? '' ) ) );
		update_option( 'fc_questionnaire', '' === $q ? FC_DB::default_questionnaire() : $q, false );
		wp_safe_redirect( self::url( array( 'msg' => $st_msg ? $st_msg : 'settings' ) ) . ( $st_msg ? '#fc-st' : '' ) );
		exit;
	}

	/* ---------- écrans ---------- */

	public static function page() {
		if ( ! current_user_can( 'fc_manage' ) ) {
			return;
		}
		$edit = absint( $_GET['edit'] ?? 0 ); // phpcs:ignore WordPress.Security.NonceVerification
		$msg  = sanitize_key( $_GET['msg'] ?? '' ); // phpcs:ignore WordPress.Security.NonceVerification
		$msgs = array(
			'created'  => 'Espace créé. Choisis maintenant qui y a accès, puis enregistre.',
			'saved'    => 'Modifications enregistrées.',
			'deleted'  => 'Espace supprimé.',
			'settings' => 'Réglages enregistrés.',
			'confirm'  => 'Coche la case de confirmation pour supprimer l’espace.',
			'st_base'  => 'Réglages enregistrés, sauf l’adresse de l’API Storrito : colle celle de Storrito → API Credentials (elle finit par « .storrito.com »).',
		);
		echo '<div class="wrap">';
		if ( isset( $msgs[ $msg ] ) ) {
			printf( '<div class="notice notice-%s is-dismissible"><p>%s</p></div>', in_array( $msg, array( 'confirm', 'st_base' ), true ) ? 'warning' : 'success', esc_html( $msgs[ $msg ] ) );
		}
		$feed = $edit ? FC_DB::feed( $edit ) : null;
		if ( $feed ) {
			self::edit_screen( $feed );
		} else {
			self::list_screen();
		}
		echo '</div>';
	}

	private static function client_users( $also_ids = array() ) {
		$users = get_users(
			array(
				'role'    => 'fc_client',
				'orderby' => 'display_name',
			)
		);
		$have = wp_list_pluck( $users, 'ID' );
		$more = array_diff( $also_ids, $have );
		if ( $more ) {
			$users = array_merge( $users, get_users( array( 'include' => $more ) ) );
		}
		return $users;
	}

	private static function type_radios( $current ) {
		foreach ( FC_DB::TYPES as $key => $t ) {
			$tabs = array_map(
				function ( $k ) {
					return FC_DB::TABS[ $k ];
				},
				$t['tabs']
			);
			printf(
				'<label style="display:block;margin:0 0 8px"><input type="radio" name="type" value="%s" %s> <strong>%s</strong> <span style="color:#646970">— %s</span></label>',
				esc_attr( $key ),
				checked( $current, $key, false ),
				esc_html( $t['label'] ),
				esc_html( implode( ', ', $tabs ) )
			);
		}
	}

	private static function list_screen() {
		$feeds   = FC_DB::feeds();
		$page_id = FC_Front::page_id();
		?>
		<h1 class="wp-heading-inline">Espaces clients</h1>
		<p>Chaque client a son espace : selon son type, il y trouve son questionnaire de démarrage, sa stratégie, son calendrier, son feed à valider et ses statistiques. Il ne voit que son espace.</p>

		<?php if ( $page_id && get_post( $page_id ) ) : ?>
			<p><strong>Adresse de l’espace client :</strong> <a href="<?php echo esc_url( FC_Front::page_url() ); ?>" target="_blank"><?php echo esc_html( FC_Front::page_url() ); ?></a></p>
		<?php endif; ?>

		<table class="widefat striped" style="max-width:980px">
			<thead><tr><th>Client</th><th>Type</th><th>Accès</th><th>Actions</th></tr></thead>
			<tbody>
			<?php if ( ! $feeds ) : ?>
				<tr><td colspan="4">Aucun espace pour l’instant : crée le premier ci-dessous.</td></tr>
			<?php endif; ?>
			<?php foreach ( $feeds as $f ) : ?>
				<?php
				$s     = json_decode( (string) $f->settings, true );
				$type  = FC_DB::type_of( is_array( $s ) ? $s : array() );
				$names = array();
				foreach ( FC_DB::access_users( (int) $f->id ) as $uid ) {
					$u = get_userdata( $uid );
					if ( $u ) {
						$names[] = $u->display_name;
					}
				}
				?>
				<tr>
					<td><strong><a href="<?php echo esc_url( self::url( array( 'edit' => (int) $f->id ) ) ); ?>"><?php echo esc_html( $f->name ); ?></a></strong></td>
					<td><?php echo esc_html( FC_DB::TYPES[ $type ]['label'] ); ?></td>
					<td><?php echo $names ? esc_html( implode( ', ', $names ) ) : '<em>Personne pour l’instant</em>'; ?></td>
					<td>
						<a class="button" href="<?php echo esc_url( self::url( array( 'edit' => (int) $f->id ) ) ); ?>">Réglages</a>
						<a class="button button-primary" href="<?php echo esc_url( add_query_arg( 'fc_feed', (int) $f->id, FC_Front::page_url() ) ); ?>" target="_blank">Ouvrir l’espace</a>
					</td>
				</tr>
			<?php endforeach; ?>
			</tbody>
		</table>

		<h2 style="margin-top:2em">Nouvel espace client</h2>
		<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
			<?php wp_nonce_field( 'fc_create_feed' ); ?>
			<input type="hidden" name="action" value="fc_create_feed">
			<table class="form-table" role="presentation">
				<tr><th scope="row"><label for="fc-name">Nom du client</label></th>
					<td><input id="fc-name" name="name" type="text" class="regular-text" placeholder="Hachette Heroes" required></td></tr>
				<tr><th scope="row">Type</th><td><?php self::type_radios( 'edition' ); ?></td></tr>
				<tr><th scope="row"><label for="fc-label">Libellé des posts gérés par le client</label></th>
					<td><input id="fc-label" name="client_label" type="text" class="regular-text" placeholder="Géré côté Heroes">
					<p class="description">Affiché sur les posts que le client publie lui-même (pas de validation nécessaire).</p></td></tr>
			</table>
			<?php submit_button( 'Créer l’espace' ); ?>
		</form>

		<h2 style="margin-top:2em">Réglages</h2>
		<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
			<?php wp_nonce_field( 'fc_settings' ); ?>
			<input type="hidden" name="action" value="fc_settings">
			<table class="form-table" role="presentation">
				<tr><th scope="row">Notifications</th>
					<td><label><input type="checkbox" name="fc_notify" value="1" <?php checked( (bool) get_option( 'fc_notify', 1 ) ); ?>> M’envoyer un e-mail quand un client valide, demande une modification, écrit un commentaire, dépose un visuel ou envoie son questionnaire</label>
					<p><input name="fc_notify_email" type="email" class="regular-text" value="<?php echo esc_attr( FC_Notify::to() ); ?>"></p>
					<p class="description">Un seul récapitulatif par passage du client, 5 minutes après sa dernière action.</p></td></tr>
				<tr><th scope="row"><label for="fc-page">Page de l’espace client</label></th>
					<td><?php
					wp_dropdown_pages(
						array(
							'name'              => 'fc_page_id',
							'id'                => 'fc-page',
							'selected'          => $page_id, // phpcs:ignore WordPress.Security.EscapeOutput
							'show_option_none'  => '— Aucune —',
							'option_none_value' => 0,
						)
					);
					?>
					<p class="description">Cette page doit contenir le shortcode <code>[feed_client]</code>. Les clients y arrivent après leur connexion.</p></td></tr>
				<tr><th scope="row">Affichage</th>
					<td><label><input type="checkbox" name="fc_fullscreen" value="1" <?php checked( (bool) get_option( 'fc_fullscreen' ) ); ?>> Plein écran, sans l’en-tête ni le pied de page du thème (recommandé : chargement beaucoup plus rapide)</label></td></tr>
				<tr><th scope="row"><label for="fc-logo">Logo</label></th>
					<td><input id="fc-logo" name="fc_logo" type="url" class="large-text" value="<?php echo esc_attr( (string) get_option( 'fc_logo' ) ); ?>" placeholder="<?php echo esc_attr( FC_Front::logo_url() ); ?>">
					<p class="description">Laisse vide pour utiliser le logo de ton thème. Sinon, colle l’adresse d’une image de la médiathèque. Le logo est affiché en noir, sur le fond crème de l’espace.</p></td></tr>
				<tr id="fc-mc"><th scope="row"><label for="fc-mc-user">Metricool</label></th>
					<td><?php self::metricool_settings(); ?></td></tr>
				<tr id="fc-st"><th scope="row"><label for="fc-st-base">Storrito</label></th>
					<td><?php self::storrito_settings(); ?></td></tr>
				<tr><th scope="row"><label for="fc-quiz">Questionnaire de démarrage</label></th>
					<td><textarea id="fc-quiz" name="fc_questionnaire" rows="18" class="large-text code"><?php echo esc_textarea( (string) get_option( 'fc_questionnaire', FC_DB::default_questionnaire() ) ); ?></textarea>
					<p class="description">Une question par ligne. Une ligne qui commence par <code>#</code> crée une rubrique. Les réponses déjà données restent lisibles même si tu modifies une question.</p></td></tr>
			</table>
			<?php submit_button( 'Enregistrer les réglages' ); ?>
		</form>

		<h2 style="margin-top:2em">Donner accès à un client</h2>
		<ol>
			<li>Va dans <a href="<?php echo esc_url( admin_url( 'user-new.php' ) ); ?>">Comptes → Ajouter</a> et crée son compte avec le rôle <strong>Client (espace client)</strong>. Laisse « Envoyer une notification » coché : il recevra un e-mail pour choisir son mot de passe.</li>
			<li>Ouvre les réglages de son espace et coche son nom dans « Accès client ».</li>
			<li>Envoie-lui l’adresse de l’espace client.</li>
		</ol>
		<?php
	}

	/** Réglages généraux : connexion au compte Metricool. */
	private static function metricool_settings() {
		$has = '' !== FC_Metricool::token();
		?>
		<p style="margin-top:0">Pour programmer les posts et stories validés dans Metricool, sur la marque de chaque client. Ton offre Metricool doit donner accès à l’API ; l’identifiant et le jeton se trouvent dans Metricool, dans les paramètres de ton compte, rubrique API.</p>
		<p><label for="fc-mc-user">Identifiant du compte (userId)</label><br>
		<input id="fc-mc-user" name="fc_mc_user" type="text" inputmode="numeric" class="regular-text" value="<?php echo FC_Metricool::user_id() ? (int) FC_Metricool::user_id() : ''; ?>" autocomplete="off"></p>
		<p><label for="fc-mc-token">Jeton API</label><br>
		<input id="fc-mc-token" name="fc_mc_token" type="password" class="regular-text" value="" autocomplete="new-password" placeholder="<?php echo $has ? esc_attr( 'Enregistré : laisse vide pour le garder' ) : ''; ?>"></p>
		<?php if ( $has ) : ?>
			<p><label><input type="checkbox" name="fc_mc_forget" value="1"> Déconnecter Metricool (effacer le jeton)</label></p>
		<?php endif; ?>
		<?php
		if ( FC_Metricool::connected() ) {
			$brands = FC_Metricool::brands();
			if ( is_wp_error( $brands ) ) {
				echo '<p id="fc-mc-state" style="color:#b32d2e"><strong>Connexion impossible.</strong> ' . esc_html( $brands->get_error_message() ) . '</p>';
			} else {
				$names = array_slice( wp_list_pluck( $brands, 'label' ), 0, 6 );
				echo '<p id="fc-mc-state" style="color:#00813a"><strong>Connecté ✓</strong> ' . esc_html( count( $brands ) . ' marque' . ( count( $brands ) > 1 ? 's' : '' ) . ( $names ? ' : ' . implode( ', ', $names ) . ( count( $brands ) > 6 ? '…' : '' ) : '' ) ) . '. Choisis ensuite la marque de chaque client dans les réglages de son espace.</p>';
			}
		}
		?>
		<p class="description">Le jeton reste sur ton site : il n’est jamais envoyé aux clients, qui ne voient ni le bouton « Programmer », ni la programmation.</p>
		<?php
	}

	/** Réglages d'un espace : sa marque Metricool et l'heure de publication par défaut. */
	private static function metricool_feed( $feed ) {
		if ( ! FC_Metricool::connected() ) {
			echo '<p style="margin-top:0">Pour programmer les posts validés de cet espace dans Metricool, connecte d’abord ton compte dans les <a href="' . esc_url( self::url() . '#fc-mc' ) . '">réglages</a>.</p>';
			return;
		}
		$conf   = FC_Metricool::conf( $feed->id );
		$brands = FC_Metricool::brands( ! empty( $_GET['mc_refresh'] ) ); // phpcs:ignore WordPress.Security.NonceVerification
		if ( is_wp_error( $brands ) ) {
			echo '<p style="margin-top:0;color:#b32d2e">Liste des marques indisponible : ' . esc_html( $brands->get_error_message() ) . '</p>';
			echo '<p><label for="fc-mc-blog">Numéro de la marque (blogId)</label><br><input id="fc-mc-blog" name="mc_blog" type="text" inputmode="numeric" value="' . ( $conf['blog'] ? (int) $conf['blog'] : '' ) . '"></p>';
		} else {
			$ids = wp_list_pluck( $brands, 'id' );
			echo '<select id="fc-mc-blog" name="mc_blog"><option value="0">— Aucune : pas de programmation —</option>';
			if ( $conf['blog'] && ! in_array( $conf['blog'], $ids, true ) ) {
				printf( '<option value="%d" selected>%s</option>', (int) $conf['blog'], esc_html( ( $conf['label'] ? $conf['label'] : 'Marque n° ' . $conf['blog'] ) . ' (introuvable dans ton compte)' ) );
			}
			foreach ( $brands as $b ) {
				$nets = FC_Metricool::labels( $b['nets'] );
				printf( '<option value="%d" %s>%s</option>', (int) $b['id'], selected( $conf['blog'], $b['id'], false ), esc_html( $b['label'] . ( $nets ? ' (' . implode( ', ', $nets ) . ')' : '' ) ) );
			}
			echo '</select> <a href="' . esc_url( self::url( array( 'edit' => $feed->id, 'mc_refresh' => 1 ) ) ) . '">Actualiser la liste</a>';
		}
		if ( $conf['blog'] ) {
			self::metricool_nets( $feed->id );
		}
		echo '<p><label for="fc-mc-time">Heure de publication par défaut</label> <input id="fc-mc-time" name="mc_time" type="time" value="' . esc_attr( $conf['time'] ) . '"></p>';
		echo '<p class="description">Le bouton « Programmer » apparaît dans la fiche des posts et stories validés, avec cette heure (modifiable). Le client ne le voit pas.</p>';
	}

	/** Les réseaux de la marque de l'espace, et ceux cochés d'office quand on programme un post. */
	private static function metricool_nets( $feed_id ) {
		$nets  = FC_Metricool::brand_nets( $feed_id );
		$avail = FC_Metricool::usable( $nets );
		$other = FC_Metricool::labels( array_diff( (array) $nets, $avail ) );
		if ( ! $avail ) {
			echo '<p id="fc-mc-nets" style="color:#b32d2e">Aucun réseau à programmer sur cette marque' . ( $other ? ' (' . esc_html( implode( ', ', $other ) ) . ' se programme' . ( count( $other ) > 1 ? 'nt' : '' ) . ' depuis Metricool)' : '' ) . ' : connecte-lui Instagram ou Facebook dans Metricool, puis clique sur « Actualiser la liste ».</p>';
			return;
		}
		$pick = FC_Metricool::default_pick( FC_Metricool::conf( $feed_id ), $avail, false );
		echo '<fieldset id="fc-mc-nets" style="margin-top:12px"><legend style="margin-bottom:6px">Réseaux cochés d’office quand tu programmes un post</legend>';
		foreach ( $avail as $k ) {
			// Le style de l'administration impose la marge des libellés : l'espace vient d'un conteneur.
			printf( '<span style="display:inline-block;margin-right:20px"><label><input type="checkbox" name="mc_pick[]" value="%s" %s> %s</label></span>', esc_attr( $k ), checked( in_array( $k, $pick, true ), true, false ), esc_html( FC_Metricool::labels( array( $k ) )[0] ) );
		}
		echo '<input type="hidden" name="mc_pick_on" value="1"></fieldset>';
		echo '<p class="description">Dans la fiche d’un post, tu peux toujours en cocher d’autres ; ton dernier choix devient celui par défaut. Les stories partent sur Instagram et Facebook seulement.';
		if ( $other ) {
			echo ' ' . esc_html( FC_Metricool::and_list( $other ) ) . ' : à programmer depuis Metricool (il y faut un tableau, un titre…).';
		}
		echo '</p>';
	}

	/** Réglages généraux : connexion au compte Storrito. */
	private static function storrito_settings() {
		$has  = '' !== FC_Storrito::token();
		$base = (string) get_option( 'fc_st_base', '' );
		?>
		<p style="margin-top:0">Pour programmer les stories validées avec leurs stickers (lien, mention, sondage, question, compte à rebours, musique…). Dans Storrito, ouvre <strong>API Credentials</strong> : crée un jeton (il ne s’affiche qu’une fois) et copie l’adresse de ton API, propre à ton compte.</p>
		<p><label for="fc-st-base">Adresse de l’API</label><br>
		<input id="fc-st-base" name="fc_st_base" type="url" class="regular-text" value="<?php echo esc_attr( $base ); ?>" placeholder="https://…storrito.com/api/v1" autocomplete="off"></p>
		<p><label for="fc-st-token">Jeton (Bearer token)</label><br>
		<input id="fc-st-token" name="fc_st_token" type="password" class="regular-text" value="" autocomplete="new-password" placeholder="<?php echo $has ? esc_attr( 'Enregistré : laisse vide pour le garder' ) : ''; ?>"></p>
		<?php if ( $has ) : ?>
			<p><label><input type="checkbox" name="fc_st_forget" value="1"> Déconnecter Storrito (effacer le jeton)</label></p>
		<?php endif; ?>
		<?php
		if ( FC_Storrito::connected() ) {
			$acc = FC_Storrito::accounts( ! empty( $_GET['st_refresh'] ) ); // phpcs:ignore WordPress.Security.NonceVerification
			if ( is_wp_error( $acc ) ) {
				echo '<p id="fc-st-state" style="color:#b32d2e"><strong>Connexion impossible.</strong> ' . esc_html( $acc->get_error_message() ) . '</p>';
			} elseif ( ! $acc ) {
				echo '<p id="fc-st-state" style="color:#b32d2e"><strong>Connecté, mais aucun compte Instagram.</strong> Connecte les comptes de tes clients dans Storrito, puis <a href="' . esc_url( self::url( array( 'st_refresh' => 1 ) ) . '#fc-st' ) . '">actualise</a>.</p>';
			} else {
				$names = array_map(
					function ( $a ) {
						return '@' . $a['user'];
					},
					array_slice( $acc, 0, 6 )
				);
				echo '<p id="fc-st-state" style="color:#00813a"><strong>Connecté ✓</strong> ' . esc_html( count( $acc ) . ' compte' . ( count( $acc ) > 1 ? 's' : '' ) . ' Instagram : ' . implode( ', ', $names ) . ( count( $acc ) > 6 ? '…' : '' ) ) . '. Choisis ensuite le compte de chaque client dans les réglages de son espace.</p>';
			}
		}
		?>
		<p class="description">Le jeton reste sur ton site. Les clients voient les stickers posés sur leurs stories, pas la programmation.</p>
		<?php
	}

	/** Réglages d'un espace : le compte Instagram (connecté à Storrito) qui publie ses stories. */
	private static function storrito_feed( $feed ) {
		if ( ! FC_Storrito::connected() ) {
			echo '<p style="margin-top:0">Pour programmer les stories de cet espace avec leurs stickers, connecte d’abord Storrito dans les <a href="' . esc_url( self::url() . '#fc-st' ) . '">réglages</a>. Sans Storrito, les stories passent par Metricool, sans sticker.</p>';
			return;
		}
		$conf = FC_Storrito::conf( $feed->id );
		$acc  = FC_Storrito::accounts( ! empty( $_GET['st_refresh'] ) ); // phpcs:ignore WordPress.Security.NonceVerification
		if ( is_wp_error( $acc ) ) {
			echo '<p style="margin-top:0;color:#b32d2e">Liste des comptes indisponible : ' . esc_html( $acc->get_error_message() ) . '</p>';
			echo '<p><label for="fc-st-user">Nom du compte Instagram</label><br><input id="fc-st-user" name="st_user" type="text" value="' . esc_attr( $conf['user'] ) . '" placeholder="moncompte"></p>';
		} else {
			$names = wp_list_pluck( $acc, 'user' );
			echo '<select id="fc-st-user" name="st_user"><option value="">— Aucun : stories par Metricool, sans sticker —</option>';
			if ( '' !== $conf['user'] && ! in_array( $conf['user'], $names, true ) ) {
				printf( '<option value="%s" selected>@%s (pas connecté à Storrito)</option>', esc_attr( $conf['user'] ), esc_html( $conf['user'] ) );
			}
			foreach ( $acc as $a ) {
				printf( '<option value="%s" %s>@%s</option>', esc_attr( $a['user'] ), selected( $conf['user'], $a['user'], false ), esc_html( $a['user'] ) );
			}
			echo '</select> <a href="' . esc_url( self::url( array( 'edit' => $feed->id, 'st_refresh' => 1 ) ) . '#fc-st-user' ) . '">Actualiser la liste</a>';
		}
		$one = '' !== $conf['user'] ? FC_Storrito::account( $feed->id ) : null;
		if ( $one && $one['fb'] ) {
			echo '<p><label><input type="checkbox" name="st_fb" value="1" ' . checked( $conf['fb'], true, false ) . '> Partager aussi en story sur Facebook (' . esc_html( $one['fb'][0]['name'] ) . ')</label><input type="hidden" name="st_fb_on" value="1"></p>';
		}
		if ( $one && $one['unsupported'] ) {
			$no = array_map(
				function ( $t ) {
					return FC_Storrito::TYPES[ $t ][0];
				},
				$one['unsupported']
			);
			echo '<p class="description">Instagram ne propose pas à ce compte : ' . esc_html( FC_Metricool::and_list( $no ) ) . '.</p>';
		}
		echo '<p><label for="fc-st-time">Heure de publication par défaut des stories</label> <input id="fc-st-time" name="st_time" type="time" value="' . esc_attr( $conf['time'] ) . '"></p>';
		echo '<p class="description">Avec un compte choisi, la fiche de chaque story propose d’y poser des stickers, écran par écran, puis de la programmer sur Storrito. Le client voit les stickers, pas la programmation.</p>';
	}

	private static function edit_screen( $feed ) {
		$s        = $feed->settings;
		$assigned = FC_DB::access_users( $feed->id );
		$users    = self::client_users( $assigned );
		$tabs     = FC_DB::tabs_of( $s );
		?>
		<h1 class="wp-heading-inline"><?php echo esc_html( $feed->name ); ?></h1>
		<a class="page-title-action" href="<?php echo esc_url( add_query_arg( 'fc_feed', $feed->id, FC_Front::page_url() ) ); ?>" target="_blank">Ouvrir l’espace</a>
		<p><a href="<?php echo esc_url( self::url() ); ?>">← Tous les espaces</a></p>

		<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
			<?php wp_nonce_field( 'fc_save_feed' ); ?>
			<input type="hidden" name="action" value="fc_save_feed">
			<input type="hidden" name="feed" value="<?php echo (int) $feed->id; ?>">
			<table class="form-table" role="presentation">
				<tr><th scope="row"><label for="fc-name">Nom du client</label></th>
					<td><input id="fc-name" name="name" type="text" class="regular-text" value="<?php echo esc_attr( $feed->name ); ?>" required></td></tr>
				<tr><th scope="row">Type</th><td id="fc-types"><?php self::type_radios( FC_DB::type_of( $s ) ); ?></td></tr>
				<tr><th scope="row">Onglets</th>
					<td><fieldset id="fc-tabs">
					<?php foreach ( FC_DB::TABS as $key => $label ) : ?>
						<label style="display:inline-block;margin:0 18px 6px 0"><input type="checkbox" name="tabs[]" value="<?php echo esc_attr( $key ); ?>" <?php checked( in_array( $key, $tabs, true ) ); ?>> <?php echo esc_html( $label ); ?></label>
					<?php endforeach; ?>
					</fieldset>
					<p class="description">Changer de type coche les onglets habituels de ce type ; tu peux ensuite ajuster.</p></td></tr>
				<tr><th scope="row"><label for="fc-label">Libellé des posts gérés par le client</label></th>
					<td><input id="fc-label" name="client_label" type="text" class="regular-text" value="<?php echo esc_attr( $s['clientLabel'] ); ?>"></td></tr>
				<tr><th scope="row">Accès client</th>
					<td>
						<?php if ( ! $users ) : ?>
							<p>Aucun compte client pour l’instant. <a href="<?php echo esc_url( admin_url( 'user-new.php' ) ); ?>">Crée un compte</a> avec le rôle <strong>Client (espace client)</strong>, puis reviens ici.</p>
						<?php else : ?>
							<fieldset>
							<?php foreach ( $users as $u ) : ?>
								<label style="display:block;margin:0 0 6px"><input type="checkbox" name="users[]" value="<?php echo (int) $u->ID; ?>" <?php checked( in_array( (int) $u->ID, $assigned, true ) ); ?>> <?php echo esc_html( $u->display_name ); ?> <span style="color:#646970">(<?php echo esc_html( $u->user_email ); ?>)</span></label>
							<?php endforeach; ?>
							</fieldset>
							<p class="description"><a href="<?php echo esc_url( admin_url( 'user-new.php' ) ); ?>">Ajouter un compte client</a></p>
						<?php endif; ?>
					</td></tr>
				<tr><th scope="row">Ce que le client peut faire</th>
					<td><p>Valider les posts, les commenter, remplir son questionnaire : toujours.</p>
					<label><input type="checkbox" name="client_arrange" value="1" <?php checked( ! empty( $s['clientArrange'] ) ); ?>> Glisser-déposer : ajouter, remplacer ou retirer des visuels (images, carrousels, vidéos) et changer l’ordre des posts</label>
					<p class="description">Ajouter, supprimer ou renommer des posts, la stratégie et les statistiques restent réservés à l’administration.</p></td></tr>
				<tr><th scope="row"><label for="fc-mc-blog">Marque Metricool</label></th>
					<td><?php self::metricool_feed( $feed ); ?></td></tr>
				<tr><th scope="row"><label for="fc-st-user">Stories avec Storrito</label></th>
					<td><?php self::storrito_feed( $feed ); ?></td></tr>
			</table>
			<?php submit_button( 'Enregistrer' ); ?>
		</form>

		<h2 style="margin-top:2em">Importer depuis l’artefact Claude</h2>
		<p>Dans l’artefact, clique sur <strong>Exporter pour OVH</strong> pour obtenir <code>feed-export.json</code>, puis choisis ce fichier ici. Les posts, visuels et validations sont ajoutés à cet espace.</p>
		<p>Pour importer une liste de posts depuis Excel, ouvre l’espace et utilise le bouton <strong>Importer un Excel</strong> de l’onglet Feed.</p>
		<p>
			<input type="file" id="fc-import-file" accept=".json,application/json">
			<button type="button" class="button button-primary" id="fc-import-btn" data-feed="<?php echo (int) $feed->id; ?>">Importer</button>
		</p>
		<p id="fc-import-status" aria-live="polite"></p>

		<h2 style="margin-top:2em">Supprimer cet espace</h2>
		<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
			<?php wp_nonce_field( 'fc_delete_feed' ); ?>
			<input type="hidden" name="action" value="fc_delete_feed">
			<input type="hidden" name="feed" value="<?php echo (int) $feed->id; ?>">
			<p><label><input type="checkbox" name="confirm" value="1"> Je confirme : supprimer définitivement cet espace, ses posts, visuels, documents, réponses et statistiques.</label></p>
			<?php
			$tools = array_filter( array( FC_Metricool::connected() ? 'Metricool' : '', FC_Storrito::connected() ? 'Storrito' : '' ) );
			if ( $tools ) :
				?>
				<p class="description">Les posts et stories programmés dans <?php echo esc_html( implode( ' ou ', $tools ) ); ?> et pas encore publiés y seront retirés.</p>
			<?php endif; ?>
			<?php submit_button( 'Supprimer l’espace', 'delete' ); ?>
		</form>
		<?php
	}
}
