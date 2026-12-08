<?php
/**
 * Page « Espace client » en plein écran : servie sans le thème ni les scripts des autres extensions.
 * Variable disponible : $content (HTML de l'outil ou formulaire de connexion).
 */
defined( 'ABSPATH' ) || exit;
?><!doctype html>
<html <?php language_attributes(); ?>>
<head>
<meta charset="<?php bloginfo( 'charset' ); ?>">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="robots" content="noindex,nofollow">
<meta name="color-scheme" content="light">
<meta name="theme-color" content="#F5F3EC">
<title><?php echo esc_html( get_bloginfo( 'name' ) . ' – Espace client' ); ?></title>
<?php wp_site_icon(); ?>
<?php FC_Front::print_preloads(); ?>
<link rel="stylesheet" href="<?php echo esc_url( FC_URL . 'assets/front.css?ver=' . FC_VERSION ); ?>">
</head>
<body class="fc-full">
<?php echo $content; // phpcs:ignore WordPress.Security.EscapeOutput -- HTML produit et échappé par FC_Front::render() ?>
<?php if ( is_user_logged_in() ) : ?>
<script src="<?php echo esc_url( FC_URL . 'assets/app.js?ver=' . FC_VERSION ); ?>" defer data-no-optimize="1" data-noptimize="1" data-no-defer="1" data-cfasync="false" nowprocket></script>
<?php endif; ?>
</body>
</html>
