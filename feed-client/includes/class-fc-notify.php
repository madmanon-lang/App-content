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

			// « dont 1 story » : les stories sont signalées comme telles, dans l'objet comme dans le message.
			$dont  = function ( $list ) {
				$n = count( array_filter( $list, function ( $e ) { return 'story' === ( $e['kind'] ?? '' ); } ) );
				return $n ? ' (dont ' . $n . ' stor' . ( $n > 1 ? 'ies' : 'y' ) . ')' : '';
			};
			$parts = array();
			if ( $ok ) {
				$parts[] = count( $ok ) . ' validé' . ( count( $ok ) > 1 ? 's' : '' ) . $dont( $ok );
			}
			if ( $fix ) {
				$parts[] = count( $fix ) . ' à modifier' . $dont( $fix );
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

			$html = self::section( '✓ Validés', $ok, '#D3E4C6' )
				. self::section( '✎ À modifier', $fix, '#F5D5C6' )
				. self::section( 'Commentaires', $comments, '#D5DCEF' )
				. self::section( 'Visuels déposés', $uploads, '#ECE9E0' );
			if ( $quiz ) {
				$html .= '<h3 style="font:700 16px/1.2 Arial,Helvetica,sans-serif;letter-spacing:-.02em;margin:24px 0 8px;color:#141414">Questionnaire de démarrage envoyé</h3><p style="margin:0">'
					. (int) ( $quiz['answered'] ?? 0 ) . ' réponse(s). <a href="' . esc_url( $link . '#questionnaire' ) . '" style="color:#2E44B5">Lire les réponses</a></p>';
			}

			$body = '<div style="background:#F5F3EC;padding:28px 16px;font:15px/1.55 Arial,Helvetica,sans-serif;color:#141414">'
				. '<div style="max-width:560px;margin:0 auto;background:#fff;border-radius:22px;overflow:hidden;border:1px solid #e4e1d8">'
				. '<div style="background:#D5DCEF;color:#141414;padding:22px 24px"><div style="font:11px/1 Menlo,Consolas,monospace;text-transform:uppercase;letter-spacing:.08em;margin:0 0 8px">Espace client</div><div style="font:700 24px/1.05 Arial,Helvetica,sans-serif;letter-spacing:-.04em">' . esc_html( $name ) . '</div></div>'
				. '<div style="padding:22px 24px 26px">'
				. '<p style="margin:0 0 6px"><strong>' . esc_html( implode( ', ', $users ) ) . '</strong> vient de mettre à jour son espace client.</p>'
				. $html
				. '<p style="margin:26px 0 0"><a href="' . esc_url( $link ) . '" style="display:inline-block;background:#141414;color:#F5F3EC;padding:13px 22px;border-radius:999px;text-decoration:none;font:12px/1 Menlo,Consolas,monospace;text-transform:uppercase;letter-spacing:.07em">Ouvrir l’espace client</a></p>'
				. '</div></div></div>';

			wp_mail( self::to(), $subject, $body, array( 'Content-Type: text/html; charset=UTF-8' ) );
		}
	}

	/**
	 * Bilan du mois publié : un e-mail à chaque compte client de l'espace (prénom, chiffres clés, mot de l'agence,
	 * lien direct vers le bilan). Les réponses du client arrivent à l'agence. $copy : une copie à l'agence.
	 * Retourne array( 'sent' => nombre d'e-mails partis chez le client, 'warn' => message pour l'agence ou '' ).
	 */
	public static function bilan( $feed, $month, $stats, $copy = false ) {
		$entry  = $stats[ $month ];
		$agency = FC_DB::agency_label();
		$label  = self::month_label( $month );
		$link   = add_query_arg( array( 'fc_feed' => (int) $feed->id, 'fc_bilan' => $month ), FC_Front::page_url() ) . '#stats';

		// Mois précédent, pour l'évolution.
		$prev = gmdate( 'Y-m', strtotime( $month . '-01 -1 month' ) );
		$prev = is_array( $stats[ $prev ] ?? null ) ? $stats[ $prev ] : array();
		$figs = '';
		$n    = 0;
		foreach ( FC_DB::METRICS as $k => $name ) {
			if ( ! isset( $entry[ $k ] ) || $n >= 4 ) {
				continue;
			}
			$v   = (float) $entry[ $k ];
			$evo = '';
			if ( isset( $prev[ $k ] ) && (float) $prev[ $k ] > 0 ) {
				$pct = ( $v - (float) $prev[ $k ] ) / (float) $prev[ $k ] * 100;
				$r   = (int) round( abs( $pct ) );
				$evo = abs( $pct ) < 0.5 ? '<span style="color:#5E5B54">stable</span>'
					: '<span style="color:' . ( $pct > 0 ? '#2F6B2A' : '#9A4324' ) . '">' . ( $pct > 0 ? '▲ +' : '▼ −' ) . ( $r ? $r : '&lt;1' ) . ' %</span>';
			}
			$figs .= '<td style="width:50%;padding:12px 14px;border:1px solid #ebe8e0;border-radius:14px;vertical-align:top">'
				. '<div style="font:700 26px/1.05 Arial,Helvetica,sans-serif;letter-spacing:-.03em">' . esc_html( self::num( $v ) ) . '</div>'
				. '<div style="font:11px/1.3 Menlo,Consolas,monospace;text-transform:uppercase;letter-spacing:.06em;color:#5E5B54;margin-top:6px">' . esc_html( $name ) . '</div>'
				. ( $evo ? '<div style="font-size:13px;margin-top:4px">' . $evo . '</div>' : '' ) . '</td>';
			$n++;
			if ( 0 === $n % 2 ) {
				$figs .= '</tr><tr>';
			}
		}
		$figs = $figs ? '<table role="presentation" cellspacing="8" cellpadding="0" style="width:100%;margin:6px 0 0;border-collapse:separate"><tr>' . $figs . '</tr></table>' : '';

		$note = trim( (string) ( $entry['note'] ?? '' ) );
		$note = mb_strlen( $note ) > 400 ? rtrim( mb_substr( $note, 0, 400 ) ) . '…' : $note;
		$note = '' !== $note ? '<div style="margin:20px 0 0;padding:14px 16px;background:#F5F3EC;border-radius:14px"><div style="font:11px/1 Menlo,Consolas,monospace;text-transform:uppercase;letter-spacing:.06em;color:#5E5B54;margin:0 0 8px">Le mot de ' . esc_html( $agency ) . '</div><div style="white-space:pre-line">' . esc_html( $note ) . '</div></div>' : '';

		$more    = ! empty( $entry['top'] ) ? 'avec les graphiques et les posts qui ont le mieux marché' : 'avec les graphiques mois par mois';
		$subject = sprintf( '%s · Votre bilan de %s', $agency, $label );
		$mail    = function ( $first ) use ( $feed, $label, $figs, $note, $link, $more ) {
			return '<div style="background:#F5F3EC;padding:28px 16px;font:15px/1.55 Arial,Helvetica,sans-serif;color:#141414">'
				. '<div style="max-width:560px;margin:0 auto;background:#fff;border-radius:22px;overflow:hidden;border:1px solid #e4e1d8">'
				. '<div style="background:#D5DCEF;color:#141414;padding:22px 24px"><div style="font:11px/1 Menlo,Consolas,monospace;text-transform:uppercase;letter-spacing:.08em;margin:0 0 8px">Bilan du mois · ' . esc_html( $label ) . '</div><div style="font:700 24px/1.05 Arial,Helvetica,sans-serif;letter-spacing:-.04em">' . esc_html( $feed->name ) . '</div></div>'
				. '<div style="padding:22px 24px 26px">'
				. '<p style="margin:0">Bonjour' . ( '' !== $first ? ' ' . esc_html( $first ) : '' ) . ',</p>'
				. '<p style="margin:10px 0 0">Votre bilan de ' . esc_html( $label ) . ' est en ligne dans votre espace client. Voici les chiffres du mois :</p>'
				. $figs . $note
				. '<p style="margin:24px 0 0">Le bilan complet, ' . $more . ', se télécharge en PDF depuis votre espace.</p>'
				. '<p style="margin:20px 0 0"><a href="' . esc_url( $link ) . '" style="display:inline-block;background:#141414;color:#F5F3EC;padding:13px 22px;border-radius:999px;text-decoration:none;font:12px/1 Menlo,Consolas,monospace;text-transform:uppercase;letter-spacing:.07em">Voir le bilan</a></p>'
				. '<p style="margin:22px 0 0;color:#5E5B54;font-size:13px">Une question sur vos chiffres ? Répondez simplement à cet e-mail.</p>'
				. '</div></div></div>';
		};

		$headers = array( 'Content-Type: text/html; charset=UTF-8' );
		if ( is_email( self::to() ) ) {
			$headers[] = 'Reply-To: ' . $agency . ' <' . self::to() . '>';
		}
		$sent  = 0;
		$fail  = 0;
		$first = '';
		foreach ( FC_DB::access_users( $feed->id ) as $uid ) {
			$u = get_userdata( $uid );
			if ( ! $u || ! is_email( $u->user_email ) || user_can( $u, 'fc_manage' ) ) {
				continue;
			}
			$name = trim( (string) $u->first_name );
			$name = '' !== $name ? $name : trim( (string) preg_split( '/\s+/', (string) $u->display_name )[0] );
			if ( '' === $first ) {
				$first = $name;
			}
			if ( wp_mail( $u->user_email, $subject, $mail( $name ), $headers ) ) {
				$sent++;
			} else {
				$fail++;
			}
		}
		if ( $copy && is_email( self::to() ) ) {
			wp_mail( self::to(), '[Copie] ' . $subject, $mail( $first ), array( 'Content-Type: text/html; charset=UTF-8' ) );
		}

		$warn = '';
		if ( ! $sent && ! $fail ) {
			$warn = 'Aucun compte client avec une adresse e-mail n’est rattaché à cet espace : personne n’a été prévenu.';
		} elseif ( $fail ) {
			$warn = $fail . ' e-mail' . ( $fail > 1 ? 's' : '' ) . ' n’' . ( $fail > 1 ? 'ont' : 'a' ) . ' pas pu partir. Vérifie l’envoi des e-mails du site (extension SMTP).';
		}
		return array( 'sent' => $sent, 'warn' => $warn );
	}

	/** « novembre 2026 ». */
	public static function month_label( $month ) {
		$mois = array( 'janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre' );
		$m    = (int) substr( $month, 5, 2 );
		return ( $m >= 1 && $m <= 12 ? $mois[ $m - 1 ] : '' ) . ' ' . substr( $month, 0, 4 );
	}

	/** 12 480, 1,2 (format français, espace insécable). */
	private static function num( $v ) {
		$dec = floor( $v ) == $v ? 0 : 1; // phpcs:ignore Universal.Operators.StrictComparisons
		return str_replace( ' ', "\u{00A0}", number_format( $v, $dec, ',', ' ' ) );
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
			$tag = 'story' === ( $e['kind'] ?? '' ) ? '<span style="display:inline-block;font:10px/1 Menlo,Consolas,monospace;text-transform:uppercase;letter-spacing:.06em;background:#141414;color:#F5F3EC;border-radius:999px;padding:4px 8px;margin-right:7px;vertical-align:1px">Story</span>' : '';
			$li .= '<li style="padding:9px 0;border-top:1px solid #ebe8e0">' . $tag . '<strong>' . esc_html( $e['subject'] ?? '' ) . '</strong>'
				. ( $d ? ' <span style="color:#5E5B54">· ' . esc_html( $d ) . '</span>' : '' )
				. ( ! empty( $e['sched'] ) ? '<br><span style="color:#B4462A">Déjà programmé dans Metricool : pense à le modifier ou à l’annuler.</span>' : '' )
				. ( '' !== $txt ? '<br><em style="white-space:pre-line">« ' . esc_html( $txt ) . ' »</em>' : '' ) . '</li>';
		}
		return '<h3 style="font:700 16px/1.2 Arial,Helvetica,sans-serif;letter-spacing:-.02em;margin:24px 0 8px;color:#141414"><span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:' . esc_attr( $color ) . ';margin-right:8px;border:1px solid rgba(20,20,20,.25)"></span>' . esc_html( $title ) . '</h3><ul style="list-style:none;margin:0;padding:0">' . $li . '</ul>';
	}
}
