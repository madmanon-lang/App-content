<?php
/**
 * Côté site : shortcode [feed_client], mode plein écran (sans le thème, plus rapide),
 * connexion des clients et rôle « Client » tenu à l'écart de l'administration.
 */

defined( 'ABSPATH' ) || exit;

class FC_Front {

	public static function init() {
		add_shortcode( 'feed_client', array( __CLASS__, 'shortcode' ) );
		add_action( 'template_redirect', array( __CLASS__, 'maybe_fullscreen' ), 1 );
		add_action( 'wp_enqueue_scripts', array( __CLASS__, 'enqueue' ) );
		add_action( 'wp_head', array( __CLASS__, 'preload_fonts' ), 2 );
		add_filter( 'script_loader_tag', array( __CLASS__, 'script_tag' ), 10, 2 );
		add_filter( 'wp_robots', array( __CLASS__, 'robots' ) );
		add_action( 'wp_login_failed', array( __CLASS__, 'login_failed' ), PHP_INT_MAX ); // après les extensions anti-force brute
		add_filter( 'rest_pre_dispatch', array( __CLASS__, 'lock_client_profile' ), 10, 3 );
		add_filter( 'login_redirect', array( __CLASS__, 'login_redirect' ), 10, 3 );
		add_action( 'admin_init', array( __CLASS__, 'keep_clients_out_of_admin' ) );
		add_filter( 'show_admin_bar', array( __CLASS__, 'admin_bar' ) );
		add_action( 'deleted_user', array( __CLASS__, 'forget_user' ) );
	}

	/* ---------- utilitaires ---------- */

	public static function page_id() {
		return (int) get_option( 'fc_page_id' );
	}

	public static function page_url() {
		$id  = self::page_id();
		$url = $id ? get_permalink( $id ) : '';
		return $url ? $url : home_url( '/' );
	}

	public static function is_client( $user = null ) {
		$user = $user ? $user : wp_get_current_user();
		return $user && $user->exists() && in_array( 'fc_client', (array) $user->roles, true ) && ! user_can( $user, 'fc_manage' );
	}

	private static function current_has_app() {
		if ( ! is_singular() ) {
			return false;
		}
		$post = get_post();
		return $post && has_shortcode( $post->post_content, 'feed_client' );
	}

	private static function is_fullscreen_request() {
		return get_option( 'fc_fullscreen' ) && is_page() && get_queried_object_id() === self::page_id() && self::current_has_app();
	}

	/* ---------- affichage ---------- */

	public static function shortcode( $atts ) {
		$atts = shortcode_atts( array( 'feed' => 0 ), $atts, 'feed_client' );
		return self::render( (int) $atts['feed'] );
	}

	/** Mode plein écran : la page est servie sans le thème ni les autres extensions, donc très légère. */
	public static function maybe_fullscreen() {
		if ( self::current_has_app() ) {
			send_frame_options_header(); // l'espace ne peut pas être affiché dans un cadre d'un autre site
		}
		if ( ! self::is_fullscreen_request() ) {
			return;
		}
		send_frame_options_header();
		nocache_headers();
		$content = self::render( 0, true );
		include FC_DIR . 'templates/fullscreen.php';
		exit;
	}

	public static function enqueue() {
		if ( ! self::current_has_app() || self::is_fullscreen_request() ) {
			return;
		}
		wp_enqueue_style( 'fc-front', FC_URL . 'assets/front.css', array(), FC_VERSION );
		if ( is_user_logged_in() ) {
			wp_enqueue_script(
				'fc-app',
				FC_URL . 'assets/app.js',
				array(),
				FC_VERSION,
				array(
					'in_footer' => true,
					'strategy'  => 'defer',
				)
			);
		}
	}

	public static function preload_fonts() {
		if ( self::current_has_app() ) {
			self::print_preloads();
		}
	}

	public static function print_preloads() {
		foreach ( array( 'inter-tight', 'jetbrains-mono', 'instrument-serif-italic' ) as $f ) {
			printf( '<link rel="preload" href="%s" as="font" type="font/woff2" crossorigin>' . "\n", esc_url( FC_URL . 'assets/fonts/' . $f . '.woff2' ) );
		}
	}

	/** Évite que les extensions d'optimisation (cache, « retarder le JavaScript »…) ralentissent l'outil. */
	public static function script_tag( $tag, $handle ) {
		if ( 'fc-app' === $handle ) {
			$tag = str_replace( ' src=', ' data-no-optimize="1" data-noptimize="1" data-no-defer="1" data-cfasync="false" nowprocket src=', $tag );
		}
		return $tag;
	}

	public static function robots( $robots ) {
		if ( self::current_has_app() ) {
			$robots['noindex']  = true;
			$robots['nofollow'] = true;
		}
		return $robots;
	}

	private static function current_url() {
		$url = get_permalink();
		if ( ! $url ) {
			$url = self::page_url();
		}
		if ( isset( $_GET['fc_feed'] ) ) { // phpcs:ignore WordPress.Security.NonceVerification
			$url = add_query_arg( 'fc_feed', absint( $_GET['fc_feed'] ), $url ); // phpcs:ignore WordPress.Security.NonceVerification
		}
		// Lien « Voir le bilan » de l'e-mail : le mois à ouvrir, gardé si le client doit d'abord se connecter.
		$bilan = isset( $_GET['fc_bilan'] ) ? sanitize_text_field( wp_unslash( $_GET['fc_bilan'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification
		if ( preg_match( '/^\d{4}-(0[1-9]|1[0-2])$/', $bilan ) ) {
			$url = add_query_arg( 'fc_bilan', $bilan, $url );
		}
		return $url;
	}

	public static function render( $feed_attr = 0, $fullscreen = false ) {
		if ( ! defined( 'DONOTCACHEPAGE' ) ) {
			define( 'DONOTCACHEPAGE', true );
		}
		if ( ! is_user_logged_in() ) {
			return self::login_box();
		}

		$uid    = get_current_user_id();
		$user   = wp_get_current_user();
		$manage = current_user_can( 'fc_manage' );
		$feeds  = FC_DB::feeds_for_user( $uid );
		$here   = self::current_url();

		if ( ! $feeds ) {
			$html = $manage
				? '<h1>Aucun espace client</h1><p>Crée le premier espace client depuis l’administration.</p><p><a class="fc-btn" href="' . esc_url( admin_url( 'admin.php?page=feed-client' ) ) . '">Créer un espace</a></p>'
				: '<p class="fc-manu">Bonjour,</p><h1>' . esc_html( $user->display_name ) . '</h1><p>Votre espace client est en cours de préparation. Il apparaîtra ici dès qu’il sera prêt.</p>';
			$html .= '<p class="fc-small"><a href="' . esc_url( wp_logout_url( remove_query_arg( 'fc_feed', $here ) ) ) . '">Se déconnecter</a></p>';
			return self::card( $html );
		}

		$ids     = array_map( 'intval', wp_list_pluck( $feeds, 'id' ) );
		$want    = isset( $_GET['fc_feed'] ) ? absint( $_GET['fc_feed'] ) : (int) $feed_attr; // phpcs:ignore WordPress.Security.NonceVerification
		$last    = (int) get_user_meta( $uid, 'fc_last_feed', true );
		$feed_id = in_array( $want, $ids, true ) ? $want : ( in_array( $last, $ids, true ) ? $last : $ids[0] );
		if ( $feed_id !== $last ) {
			update_user_meta( $uid, 'fc_last_feed', $feed_id ); // on rouvre le dernier feed consulté
		}
		$c = FC_REST::ctx( $feed_id );
		if ( is_wp_error( $c ) ) {
			return self::card( '<p>' . esc_html( $c->get_error_message() ) . '</p>' );
		}

		$base = remove_query_arg( array( 'fc_feed', 'login', 'fc_bilan' ), $here );
		$boot = array(
			'rest'     => esc_url_raw( rest_url( FC_REST::NS . '/' ) ),
			'nonce'    => wp_create_nonce( 'wp_rest' ),
			'feedId'   => $feed_id,
			'feedName' => $c['feed']->name,
			'feeds'    => array_map(
				function ( $f ) use ( $base ) {
					return array(
						'id'   => (int) $f->id,
						'name' => $f->name,
						'url'  => add_query_arg( 'fc_feed', (int) $f->id, $base ),
					);
				},
				$feeds
			),
			'user'     => array(
				'name'    => $user->display_name,
				'author'  => FC_DB::person_name( $user ),
				'first'   => $user->first_name ? $user->first_name : $user->display_name,
				'manage'  => $manage,
				'arrange' => $c['arrange'],
			),
			'logo'     => self::logo_url(),
			'tabsDef'  => FC_DB::TABS,
			'metrics'  => FC_DB::METRICS,
			'types'    => array_map(
				function ( $t ) {
					return $t['label'];
				},
				FC_DB::TYPES
			),
			'template' => FC_URL . 'assets/modele-import-posts.xlsx',
			'maxUpload' => (int) wp_max_upload_size(),
			'maxVideo'  => FC_REST::MAX_VIDEO,
			'agency'    => FC_DB::agency_label(),
			'assets'    => FC_URL . 'assets/', // polices du bilan imprimé, module PowerPoint chargé à la demande
			'ver'       => FC_VERSION,
			'logout'   => html_entity_decode( wp_logout_url( $base ) ), // l'adresse arrive en « &amp; », la page l'échappe elle-même
			'admin'    => $manage ? admin_url( 'admin.php?page=feed-client&edit=' . $feed_id ) : null,
			'site'     => $fullscreen ? array(
				'name' => get_bloginfo( 'name' ),
				'url'  => home_url( '/' ),
			) : null,
			'mc'       => FC_Metricool::boot( $feed_id ), // agence uniquement (null pour un client)
			'st'       => FC_Storrito::boot( $feed_id ), // agence uniquement, Storrito connecté
			'state'    => FC_DB::state( $c['feed'] ),
		);

		$css = (string) file_get_contents( FC_DIR . 'assets/app.css' ); // phpcs:ignore WordPress.WP.AlternativeFunctions
		ob_start();
		include FC_DIR . 'templates/app.php';
		return ob_get_clean();
	}

	/** Logo affiché en haut de l'espace (en noir) : réglage de l'extension, sinon le logo du thème M.AD, sinon le logo du site. */
	public static function logo_url() {
		$opt = (string) get_option( 'fc_logo' );
		if ( $opt ) {
			return esc_url_raw( $opt );
		}
		foreach ( array( 'img/logo-rose.png', 'img/logo-rose.svg' ) as $f ) {
			if ( file_exists( get_stylesheet_directory() . '/' . $f ) ) {
				return get_stylesheet_directory_uri() . '/' . $f;
			}
		}
		$id = (int) get_theme_mod( 'custom_logo' );
		return $id ? (string) wp_get_attachment_image_url( $id, 'medium' ) : '';
	}

	private static function card( $inner ) {
		$logo = self::logo_url();
		$top  = $logo ? '<img class="fc-logo skip-lazy no-lazy" data-skip-lazy="1" loading="eager" src="' . esc_url( $logo ) . '" alt="' . esc_attr( get_bloginfo( 'name' ) ) . '">' : '';
		return '<div class="fc-login"><div class="fc-card">' . $top . $inner . '</div></div>';
	}

	private static function login_box() {
		$here   = remove_query_arg( 'login', self::current_url() );
		$failed = isset( $_GET['login'] ) && 'failed' === $_GET['login']; // phpcs:ignore WordPress.Security.NonceVerification
		ob_start();
		?>
		<div class="fc-login"><div class="fc-card">
			<?php $logo = self::logo_url(); ?>
			<?php if ( $logo ) : ?>
				<img class="fc-logo skip-lazy no-lazy" data-skip-lazy="1" loading="eager" src="<?php echo esc_url( $logo ); ?>" alt="<?php echo esc_attr( get_bloginfo( 'name' ) ); ?>">
			<?php endif; ?>
			<p class="fc-eyebrow"><?php echo esc_html( get_bloginfo( 'name' ) ); ?></p>
			<h1>Votre espace <em>client</em></h1>
			<?php if ( $failed ) : ?>
				<p class="fc-err" role="alert">Identifiant ou mot de passe incorrect.</p>
			<?php endif; ?>
			<form method="post" action="<?php echo esc_url( site_url( 'wp-login.php', 'login_post' ) ); ?>">
				<label>Adresse e-mail ou identifiant
					<input type="text" name="log" autocomplete="username" autocapitalize="off" required>
				</label>
				<label>Mot de passe
					<input type="password" name="pwd" autocomplete="current-password" required>
				</label>
				<label class="fc-remember"><input type="checkbox" name="rememberme" value="forever" checked> Se souvenir de moi</label>
				<input type="hidden" name="redirect_to" value="<?php echo esc_url( $here ); ?>">
				<input type="hidden" name="fc_login" value="1">
				<button type="submit" name="wp-submit" class="fc-btn">Se connecter</button>
			</form>
			<p class="fc-small"><a href="<?php echo esc_url( wp_lostpassword_url( $here ) ); ?>">Mot de passe oublié ?</a></p>
		</div></div>
		<?php
		return ob_get_clean();
	}

	/* ---------- connexion et rôle client ---------- */

	/** En cas d'erreur, on revient sur l'espace client (plutôt que sur la page de connexion WordPress). */
	public static function login_failed() {
		if ( empty( $_POST['fc_login'] ) ) { // phpcs:ignore WordPress.Security.NonceVerification
			return;
		}
		$back = isset( $_POST['redirect_to'] ) ? esc_url_raw( wp_unslash( $_POST['redirect_to'] ) ) : self::page_url(); // phpcs:ignore WordPress.Security.NonceVerification
		wp_safe_redirect( add_query_arg( 'login', 'failed', $back ) );
		exit;
	}

	/**
	 * Un compte client ne modifie pas son profil par l'API de WordPress (nom affiché, e-mail) :
	 * son nom apparaît dans les validations et les e-mails de l'agence.
	 */
	public static function lock_client_profile( $result, $server, $request ) {
		if ( null === $result && 'GET' !== $request->get_method() && 0 === strpos( $request->get_route(), '/wp/v2/users' ) && self::is_client() ) {
			return new WP_Error( 'fc_forbidden', 'Votre accès ne permet pas cette action.', array( 'status' => 403 ) );
		}
		return $result;
	}

	public static function login_redirect( $redirect_to, $requested, $user ) {
		if ( $user instanceof WP_User && self::is_client( $user ) ) {
			if ( ! $requested || 0 === strpos( $requested, admin_url() ) ) {
				return self::page_url();
			}
		}
		return $redirect_to;
	}

	public static function keep_clients_out_of_admin() {
		if ( wp_doing_ajax() || ! self::is_client() ) {
			return;
		}
		global $pagenow;
		if ( 'admin-post.php' === $pagenow ) {
			return;
		}
		wp_safe_redirect( self::page_url() );
		exit;
	}

	public static function admin_bar( $show ) {
		return self::is_client() ? false : $show;
	}

	public static function forget_user( $user_id ) {
		global $wpdb;
		$wpdb->delete( FC_DB::t( 'access' ), array( 'user_id' => (int) $user_id ) );
	}
}
