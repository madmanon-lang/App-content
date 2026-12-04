<?php
/**
 * Administration : menu « Espace client » pour créer les feeds, choisir quels clients y ont accès,
 * importer l'export de l'artefact Claude et régler la page.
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
		array_unshift( $links, '<a href="' . esc_url( self::url() ) . '">Feeds clients</a>' );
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

	public static function create_feed() {
		self::guard( 'fc_create_feed' );
		$name  = sanitize_text_field( wp_unslash( $_POST['name'] ?? '' ) );
		$label = sanitize_text_field( wp_unslash( $_POST['client_label'] ?? '' ) );
		$id    = FC_DB::create_feed(
			$name ? $name : 'Nouveau feed',
			$label ? array( 'clientLabel' => mb_substr( $label, 0, 60 ) ) : array()
		);
		wp_safe_redirect( self::url( array( 'edit' => $id, 'msg' => 'created' ) ) );
		exit;
	}

	public static function save_feed() {
		self::guard( 'fc_save_feed' );
		$id   = absint( $_POST['feed'] ?? 0 );
		$feed = FC_DB::feed( $id );
		if ( ! $feed ) {
			wp_die( "Ce feed n'existe plus." );
		}
		$name  = sanitize_text_field( wp_unslash( $_POST['name'] ?? '' ) );
		$label = sanitize_text_field( wp_unslash( $_POST['client_label'] ?? '' ) );
		$s     = $feed->settings;
		if ( $label ) {
			$s['clientLabel'] = mb_substr( $label, 0, 60 );
		}
		$s['clientArrange'] = ! empty( $_POST['client_arrange'] );
		FC_DB::update_feed(
			$id,
			array(
				'name'     => $name ? $name : $feed->name,
				'settings' => $s,
			)
		);
		FC_DB::set_access_users( $id, array_map( 'absint', (array) wp_unslash( $_POST['users'] ?? array() ) ) );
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
		wp_safe_redirect( self::url( array( 'msg' => 'settings' ) ) );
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
			'created'  => 'Feed créé. Choisis maintenant qui y a accès, puis enregistre.',
			'saved'    => 'Modifications enregistrées.',
			'deleted'  => 'Feed supprimé.',
			'settings' => 'Réglages enregistrés.',
			'confirm'  => 'Coche la case de confirmation pour supprimer le feed.',
		);
		echo '<div class="wrap">';
		if ( isset( $msgs[ $msg ] ) ) {
			printf( '<div class="notice notice-%s is-dismissible"><p>%s</p></div>', 'confirm' === $msg ? 'warning' : 'success', esc_html( $msgs[ $msg ] ) );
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

	private static function list_screen() {
		$feeds   = FC_DB::feeds();
		$page_id = FC_Front::page_id();
		?>
		<h1 class="wp-heading-inline">Espace client</h1>
		<p>Chaque feed est l’espace d’un client : sa grille, ses validations et ses remarques. Il ne voit que les feeds auxquels tu lui donnes accès.</p>

		<?php if ( $page_id && get_post( $page_id ) ) : ?>
			<p><strong>Adresse de l’espace client :</strong> <a href="<?php echo esc_url( FC_Front::page_url() ); ?>" target="_blank"><?php echo esc_html( FC_Front::page_url() ); ?></a></p>
		<?php endif; ?>

		<h2>Feeds</h2>
		<table class="widefat striped" style="max-width:900px">
			<thead><tr><th>Nom</th><th>Accès client</th><th>Actions</th></tr></thead>
			<tbody>
			<?php if ( ! $feeds ) : ?>
				<tr><td colspan="3">Aucun feed pour l’instant : crée le premier ci-dessous.</td></tr>
			<?php endif; ?>
			<?php foreach ( $feeds as $f ) : ?>
				<?php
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
					<td><?php echo $names ? esc_html( implode( ', ', $names ) ) : '<em>Personne pour l’instant</em>'; ?></td>
					<td>
						<a class="button" href="<?php echo esc_url( self::url( array( 'edit' => (int) $f->id ) ) ); ?>">Réglages</a>
						<a class="button button-primary" href="<?php echo esc_url( add_query_arg( 'fc_feed', (int) $f->id, FC_Front::page_url() ) ); ?>" target="_blank">Ouvrir le feed</a>
					</td>
				</tr>
			<?php endforeach; ?>
			</tbody>
		</table>

		<h2 style="margin-top:2em">Nouveau feed</h2>
		<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
			<?php wp_nonce_field( 'fc_create_feed' ); ?>
			<input type="hidden" name="action" value="fc_create_feed">
			<table class="form-table" role="presentation">
				<tr><th scope="row"><label for="fc-name">Nom du feed</label></th>
					<td><input id="fc-name" name="name" type="text" class="regular-text" placeholder="Feed Hachette Heroes" required></td></tr>
				<tr><th scope="row"><label for="fc-label">Libellé des contenus gérés par le client</label></th>
					<td><input id="fc-label" name="client_label" type="text" class="regular-text" placeholder="Géré côté Heroes">
					<p class="description">Affiché sur les cases que le client publie lui-même (pas de validation nécessaire).</p></td></tr>
			</table>
			<?php submit_button( 'Créer le feed' ); ?>
		</form>

		<h2 style="margin-top:2em">Réglages de la page</h2>
		<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
			<?php wp_nonce_field( 'fc_settings' ); ?>
			<input type="hidden" name="action" value="fc_settings">
			<table class="form-table" role="presentation">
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
					<p class="description">Cette page doit contenir le shortcode <code>[feed_client]</code>. Les clients y sont envoyés après leur connexion.</p></td></tr>
				<tr><th scope="row">Affichage</th>
					<td><label><input type="checkbox" name="fc_fullscreen" value="1" <?php checked( (bool) get_option( 'fc_fullscreen' ) ); ?>> Plein écran, sans l’en-tête ni le pied de page du thème (recommandé : chargement beaucoup plus rapide)</label></td></tr>
			</table>
			<?php submit_button( 'Enregistrer les réglages' ); ?>
		</form>

		<h2 style="margin-top:2em">Donner accès à un client</h2>
		<ol>
			<li>Va dans <a href="<?php echo esc_url( admin_url( 'user-new.php' ) ); ?>">Comptes → Ajouter</a> et crée son compte avec le rôle <strong>Client (espace client)</strong>. Laisse « Envoyer une notification » coché : il recevra un e-mail pour choisir son mot de passe.</li>
			<li>Ouvre les réglages du feed et coche son nom dans « Accès client ».</li>
			<li>Envoie-lui l’adresse de l’espace client.</li>
		</ol>
		<?php
	}

	private static function edit_screen( $feed ) {
		$s        = $feed->settings;
		$assigned = FC_DB::access_users( $feed->id );
		$users    = self::client_users( $assigned );
		?>
		<h1 class="wp-heading-inline"><?php echo esc_html( $feed->name ); ?></h1>
		<a class="page-title-action" href="<?php echo esc_url( add_query_arg( 'fc_feed', $feed->id, FC_Front::page_url() ) ); ?>" target="_blank">Ouvrir le feed</a>
		<p><a href="<?php echo esc_url( self::url() ); ?>">← Tous les feeds</a></p>

		<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
			<?php wp_nonce_field( 'fc_save_feed' ); ?>
			<input type="hidden" name="action" value="fc_save_feed">
			<input type="hidden" name="feed" value="<?php echo (int) $feed->id; ?>">
			<table class="form-table" role="presentation">
				<tr><th scope="row"><label for="fc-name">Nom du feed</label></th>
					<td><input id="fc-name" name="name" type="text" class="regular-text" value="<?php echo esc_attr( $feed->name ); ?>" required></td></tr>
				<tr><th scope="row"><label for="fc-label">Libellé des contenus gérés par le client</label></th>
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
					<td><p>Valider les publications et laisser des remarques : toujours.</p>
					<label><input type="checkbox" name="client_arrange" value="1" <?php checked( ! empty( $s['clientArrange'] ) ); ?>> Glisser-déposer : déposer ou remplacer des visuels et changer l’ordre des cases</label>
					<p class="description">Ajouter, supprimer ou renommer des cases reste réservé à l’administration.</p></td></tr>
			</table>
			<?php submit_button( 'Enregistrer' ); ?>
		</form>

		<h2 style="margin-top:2em">Importer depuis l’artefact Claude</h2>
		<p>Dans l’artefact, clique sur <strong>Exporter pour OVH</strong> pour obtenir <code>feed-export.json</code>, puis choisis ce fichier ici. Les cases, visuels et validations sont ajoutés à ce feed.</p>
		<p>
			<input type="file" id="fc-import-file" accept=".json,application/json">
			<button type="button" class="button button-primary" id="fc-import-btn" data-feed="<?php echo (int) $feed->id; ?>">Importer</button>
		</p>
		<p id="fc-import-status" aria-live="polite"></p>

		<h2 style="margin-top:2em">Supprimer ce feed</h2>
		<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
			<?php wp_nonce_field( 'fc_delete_feed' ); ?>
			<input type="hidden" name="action" value="fc_delete_feed">
			<input type="hidden" name="feed" value="<?php echo (int) $feed->id; ?>">
			<p><label><input type="checkbox" name="confirm" value="1"> Je confirme : supprimer définitivement ce feed, ses cases, ses visuels et ses validations.</label></p>
			<?php submit_button( 'Supprimer le feed', 'delete' ); ?>
		</form>
		<?php
	}
}
