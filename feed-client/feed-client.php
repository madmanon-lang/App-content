<?php
/**
 * Plugin Name:       Espace client M.AD
 * Description:       Espace client sur votre site : questionnaire de démarrage, stratégie, calendrier, feed Instagram et stories à valider, programmation dans Metricool et Storrito (stories avec stickers), statistiques et bilan du mois. Shortcode : [feed_client].
 * Version:           2.8.0
 * Requires at least: 6.2
 * Requires PHP:      7.4
 * License:           GPL-2.0-or-later
 * Text Domain:       feed-client
 */

defined( 'ABSPATH' ) || exit;

define( 'FC_VERSION', '2.8.0' );
define( 'FC_DB_VERSION', '7' );
define( 'FC_FILE', __FILE__ );
define( 'FC_DIR', plugin_dir_path( __FILE__ ) );
define( 'FC_URL', plugin_dir_url( __FILE__ ) );

require_once FC_DIR . 'includes/class-fc-db.php';
require_once FC_DIR . 'includes/class-fc-notify.php';
require_once FC_DIR . 'includes/class-fc-metricool.php';
require_once FC_DIR . 'includes/class-fc-storrito.php';
require_once FC_DIR . 'includes/class-fc-rest.php';
require_once FC_DIR . 'includes/class-fc-front.php';
require_once FC_DIR . 'includes/class-fc-admin.php';

/**
 * Installation : tables, rôle « Client », droits de l'administrateur et page « Espace client ».
 */
function fc_activate() {
	FC_DB::install();

	add_role( 'fc_client', 'Client (espace client)', array( 'read' => true ) );
	$admin = get_role( 'administrator' );
	if ( $admin ) {
		$admin->add_cap( 'fc_manage' );
	}

	$page_id = (int) get_option( 'fc_page_id' );
	if ( ! $page_id || ! get_post( $page_id ) || 'trash' === get_post_status( $page_id ) ) {
		$page_id = wp_insert_post(
			array(
				'post_type'    => 'page',
				'post_status'  => 'publish',
				'post_title'   => 'Espace client',
				'post_name'    => 'espace-client',
				'post_content' => "<!-- wp:shortcode -->\n[feed_client]\n<!-- /wp:shortcode -->",
			)
		);
		if ( $page_id && ! is_wp_error( $page_id ) ) {
			update_option( 'fc_page_id', (int) $page_id );
		}
	}
	add_option( 'fc_fullscreen', 1 );
	add_option( 'fc_notify', 1 );
	add_option( 'fc_notify_email', get_option( 'admin_email' ) );
	add_option( 'fc_questionnaire', FC_DB::default_questionnaire(), '', false );
}
register_activation_hook( __FILE__, 'fc_activate' );

/** Mise à jour des tables et réglages si l'extension a été remplacée par une version plus récente. */
add_action(
	'plugins_loaded',
	function () {
		if ( get_option( 'fc_db_version' ) !== FC_DB_VERSION ) {
			FC_DB::install();
			add_option( 'fc_notify', 1 );
			add_option( 'fc_notify_email', get_option( 'admin_email' ) );
			add_option( 'fc_questionnaire', FC_DB::default_questionnaire(), '', false );
		}
	}
);

FC_Notify::init();
FC_REST::init();
FC_Front::init();
FC_Admin::init();
