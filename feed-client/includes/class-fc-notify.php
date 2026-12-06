<?php
/**
 * Notifications par e-mail : quand un client valide, demande une modification, écrit un commentaire,
 * dépose un visuel ou envoie son questionnaire, un récapitulatif part 5 minutes après sa dernière action
 * (un seul e-mail par passage du client, pas un e-mail par clic).
 */

defined( 'ABSPATH' ) || exit;

class FC_Notify {

	const HOOK  = 'fc_send_digest';
	const QUEUE = 'fc_notify_queue';
	const WAIT  = 300;   // 5 min après la dernière action.
	const MAX   = 1800;  // jamais plus de 30 min après la première.

	public static function init() {
		add_action( self::HOOK, array( __CLASS__, 'send' ) );
	}

	public static function to() {
		$to = (string) get_option( 'fc_notify_email' );
		return is_email( $to ) ? $to : (string) get_option( 'admin_email' );
	}

	public static function enabled() {
		return (bool) get_option( 'fc_notify', 1 ) && is_email( self::to() );
	}

	/** Enregistre une action d'un client (les actions de l'administration ne déclenchent rien). */
	public static function record( $feed, $type, $data = array() ) {
		if ( current_user_can( 'fc_manage' ) || ! self::enabled() ) {
			return;
		}
		$q = get_option( self::QUEUE, array() );
		$q = is_array( $q ) ? $q : array();
		$u = wp_get_current_user();

		$q[] = array_merge(
			array(
				'feed'     => (int) $feed->id,
				'feedName' => (string) $feed->name,
				'user'     => $u ? $u->display_name : '',
				'type'     => $type,
				'at'       => time(),
			),
			$data
		);
		$q = array_slice( $q, -400 );
		update_option( self::QUEUE, $q, false );

		$first = (int) $q[0]['at'];
		$when  = max( time() + 30, min( time() + self::WAIT, $first + self::MAX ) );
		wp_clear_scheduled_hook( self::HOOK );
		wp_schedule_single_event( $when, self::HOOK );
	}

	/** Envoie un récapitulatif par espace client. */
	public static function send() {
		$q = get_option( self::QUEUE, array() );
		update_option( self::QUEUE, array(), false );
		if ( ! is_array( $q ) || ! $q || ! self::enabled() ) {
			return;
		}

		$by_feed = array();
		foreach ( $q as $e ) {
			$by_feed[ (int) $e['feed'] ][] = $e;
		}

		foreach ( $by_feed as $feed_id => $events ) {
			$name  = $events[0]['feedName'];
			$users = array_unique( array_filter( wp_list_pluck( $events, 'user' ) ) );

			// Pour chaque post, on ne garde que le dernier état (s'il a cliqué « Validé » puis « Modifications », seul le second compte).
			$reviews  = array();
			$uploads  = array();
			$comments = array();
			$quiz     = null;
			foreach ( $events as $e ) {
				if ( 'review' === $e['type'] ) {
					$reviews[ $e['tile'] ] = $e;
				} elseif ( 'comment' === $e['type'] && ( empty( $e['comment'] ) || FC_DB::comment( (int) $e['comment'] ) ) ) {
					$comments[] = $e; // un commentaire retiré avant l'envoi n'apparaît pas.
				} elseif ( 'upload' === $e['type'] ) {
					$uploads[ $e['tile'] ] = $e;
				} elseif ( 'questionnaire' === $e['type'] ) {
					$quiz = $e;
				}
			}
			$ok    = array_filter( $reviews, function ( $e ) { return ! empty( $e['validated'] ); } );
			$fix   = array_filter( $reviews, function ( $e ) { return empty( $e['validated'] ) && ! empty( $e['changes'] ); } );

			$parts = array();
			if ( $ok ) {
				$parts[] = count( $ok ) . ' validé' . ( count( $ok ) > 1 ? 's' : '' );
			}
			if ( $fix ) {
				$parts[] = count( $fix ) . ' à modifier';
			}
			if ( $comments ) {
				$parts[] = count( $comments ) . ' commentaire' . ( count( $comments ) > 1 ? 's' : '' );
			}
			if ( $uploads ) {
				$parts[] = count( $uploads ) . ' visuel' . ( count( $uploads ) > 1 ? 's' : '' );
			}
			if ( $quiz ) {
				$parts[] = 'questionnaire envoyé';
			}
			if ( ! $parts ) {
				continue;
			}

			$link    = add_query_arg( 'fc_feed', $feed_id, FC_Front::page_url() );
			$subject = sprintf( '[%s] %s : %s', $name, implode( ', ', $users ), implode( ', ', $parts ) );

			$html = self::section( '✓ Validés', $ok, '#AFA54B' )
				. self::section( '✎ À modifier', $fix, '#F0A0AF' )
				. self::section( 'Commentaires', $comments, '#FFEBCD' )
				. self::section( 'Visuels déposés', $uploads, '#FFEBCD' );
			if ( $quiz ) {
				$html .= '<h3 style="font:700 15px Arial,sans-serif;margin:22px 0 8px;color:#550F00">Questionnaire de démarrage envoyé</h3><p style="margin:0">'
					. (int) ( $quiz['answered'] ?? 0 ) . ' réponse(s). <a href="' . esc_url( $link . '#questionnaire' ) . '" style="color:#550F00">Lire les réponses</a></p>';
			}

			$body = '<div style="background:#FFEBCD;padding:24px;font:15px/1.5 Georgia,serif;color:#411E1E">'
				. '<div style="max-width:560px;margin:0 auto;background:#fff">'
				. '<div style="background:#550F00;color:#F0A0AF;padding:18px 22px;font:900 18px Arial,sans-serif;text-transform:uppercase;letter-spacing:-.02em">' . esc_html( $name ) . '</div>'
				. '<div style="padding:20px 22px">'
				. '<p style="margin:0 0 6px"><strong>' . esc_html( implode( ', ', $users ) ) . '</strong> vient de mettre à jour son espace client.</p>'
				. $html
				. '<p style="margin:26px 0 0"><a href="' . esc_url( $link ) . '" style="display:inline-block;background:#550F00;color:#F0A0AF;padding:12px 20px;text-decoration:none;font:900 13px Arial,sans-serif;text-transform:uppercase">Ouvrir l’espace client</a></p>'
				. '</div></div></div>';

			wp_mail( self::to(), $subject, $body, array( 'Content-Type: text/html; charset=UTF-8' ) );
		}
	}

	/** « mar. 12 janv. », en français quelle que soit la langue du site. */
	private static function day( $iso ) {
		$ts = strtotime( $iso );
		if ( ! $ts ) {
			return '';
		}
		$jours = array( 'dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.' );
		$mois  = array( 'janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.' );
		return $jours[ (int) gmdate( 'w', $ts ) ] . ' ' . (int) gmdate( 'j', $ts ) . ' ' . $mois[ (int) gmdate( 'n', $ts ) - 1 ];
	}

	private static function section( $title, $events, $color ) {
		if ( ! $events ) {
			return '';
		}
		$li = '';
		foreach ( $events as $e ) {
			$d   = ! empty( $e['date'] ) ? self::day( $e['date'] ) : '';
			$txt = (string) ( $e['remark'] ?? '' );
			$txt = mb_strlen( $txt ) > 300 ? rtrim( mb_substr( $txt, 0, 300 ) ) . '…' : $txt;
			$li .= '<li style="padding:8px 0;border-top:1px solid #eadfcd"><strong>' . esc_html( $e['subject'] ?? '' ) . '</strong>'
				. ( $d ? ' <span style="color:#8a7468">· ' . esc_html( $d ) . '</span>' : '' )
				. ( '' !== $txt ? '<br><em style="white-space:pre-line">« ' . esc_html( $txt ) . ' »</em>' : '' ) . '</li>';
		}
		return '<h3 style="font:700 15px Arial,sans-serif;margin:22px 0 8px;color:#550F00"><span style="display:inline-block;width:10px;height:10px;background:' . esc_attr( $color ) . ';margin-right:8px;border:1px solid #411E1E"></span>' . esc_html( $title ) . '</h3><ul style="list-style:none;margin:0;padding:0">' . $li . '</ul>';
	}
}
