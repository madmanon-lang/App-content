<?php
/**
 * Metricool : programmer les posts et les stories validés sur la bonne marque Metricool,
 * depuis la fiche du post. Réservé à l'agence : le client ne voit ni le bouton, ni la programmation.
 *
 * - Espace client → Réglages : identifiant du compte Metricool (userId) et jeton API. Le jeton reste sur le serveur.
 * - Réglages de chaque espace : sa marque Metricool (blogId) et l'heure de publication par défaut.
 * - Un post programmé garde la trace de sa programmation (identifiants Metricool, date, heure, visuels et légende envoyés) :
 *   s'il change ensuite, la fiche le signale et propose de le reprogrammer.
 */

defined( 'ABSPATH' ) || exit;

class FC_Metricool {

	const API      = 'https://app.metricool.com/api';
	const PLANNER  = 'https://app.metricool.com/planner';
	const TIME     = '18:00';
	const MAX_TEXT = 2200; // longueur maximale d'une légende Instagram.
	const NOCAP    = 'Impossible de programmer : ce post n’a pas de légende. Écris-la dans le champ « Légende » de la fiche, puis programme-le.';

	/* ---------- réglages ---------- */

	/** Adresse de l'API (filtre fc_metricool_api : utile pour les tests). */
	public static function base() {
		return untrailingslashit( (string) apply_filters( 'fc_metricool_api', self::API ) );
	}

	public static function token() {
		return trim( (string) get_option( 'fc_mc_token', '' ) );
	}

	public static function user_id() {
		return absint( get_option( 'fc_mc_user', 0 ) );
	}

	/** Jeton et identifiant du compte renseignés. */
	public static function connected() {
		return '' !== self::token() && self::user_id() > 0;
	}

	public static function clean_time( $v ) {
		return is_string( $v ) && preg_match( '/^([01]\d|2[0-3]):[0-5]\d$/', $v ) ? $v : null;
	}

	/** Fuseau horaire des publications : celui du site s'il est donné par ville, sinon Paris. */
	public static function tz() {
		$tz = function_exists( 'wp_timezone_string' ) ? wp_timezone_string() : '';
		return (string) apply_filters( 'fc_metricool_timezone', false !== strpos( $tz, '/' ) ? $tz : 'Europe/Paris' );
	}

	/** Marque Metricool et heure par défaut d'un espace. */
	public static function conf( $feed_id ) {
		$m    = FC_DB::get_meta( (int) $feed_id, 'metricool', array() );
		$m    = is_array( $m ) ? $m : array();
		$time = self::clean_time( $m['time'] ?? '' );
		return array(
			'blog'  => absint( $m['blog'] ?? 0 ),
			'label' => (string) ( $m['label'] ?? '' ),
			'time'  => $time ? $time : self::TIME,
		);
	}

	public static function save_conf( $feed_id, $blog, $label, $time ) {
		FC_DB::set_meta(
			(int) $feed_id,
			'metricool',
			array(
				'blog'  => absint( $blog ),
				'label' => mb_substr( (string) $label, 0, 120 ),
				'time'  => self::clean_time( $time ) ? $time : self::TIME,
			)
		);
	}

	private static function brand_name( $conf ) {
		return $conf['label'] ? $conf['label'] : ( $conf['blog'] ? 'Marque n° ' . $conf['blog'] : '' );
	}

	/** Lien vers le planning Metricool de la marque. */
	public static function planner( $blog ) {
		return add_query_arg(
			array(
				'blogId' => (int) $blog,
				'userId' => self::user_id(),
			),
			self::PLANNER
		);
	}

	/** Ce que la page de l'agence reçoit (jamais le jeton). Rien pour un client. */
	public static function boot( $feed_id ) {
		if ( ! current_user_can( 'fc_manage' ) ) {
			return null;
		}
		if ( ! self::connected() ) {
			// Pas encore connecté : la fiche explique où coller l'identifiant et le jeton.
			return array(
				'on'    => false,
				'setup' => FC_Admin::url() . '#fc-mc',
			);
		}
		$c = self::conf( $feed_id );
		return array(
			'on'      => true,
			'blog'    => $c['blog'],
			'brand'   => self::brand_name( $c ),
			'time'    => $c['time'],
			'planner' => $c['blog'] ? self::planner( $c['blog'] ) : null,
		);
	}

	/* ---------- échanges avec Metricool ---------- */

	private static function request( $method, $path, $query = array(), $body = null, $blog = 0 ) {
		$q = array( 'userId' => self::user_id() );
		if ( $blog ) {
			$q['blogId'] = (int) $blog;
		}
		$url  = self::base() . $path . '?' . http_build_query( array_merge( $q, $query ), '', '&', PHP_QUERY_RFC3986 );
		$args = array(
			'method'  => $method,
			'timeout' => 25,
			'headers' => array(
				'X-Mc-Auth' => self::token(),
				'Accept'    => 'application/json',
			),
		);
		if ( null !== $body ) {
			$args['headers']['Content-Type'] = 'application/json';
			$args['body']                    = wp_json_encode( $body );
		}
		$res = wp_remote_request( $url, $args );
		if ( is_wp_error( $res ) ) {
			return new WP_Error( 'fc_mc_network', 'Metricool ne répond pas pour le moment (' . $res->get_error_message() . '). Réessaie dans un instant.', array( 'status' => 502 ) );
		}
		$code = (int) wp_remote_retrieve_response_code( $res );
		$raw  = (string) wp_remote_retrieve_body( $res );
		$data = json_decode( $raw, true );
		if ( $code >= 200 && $code < 300 ) {
			return array(
				'code' => $code,
				'data' => $data,
				'raw'  => $raw,
			);
		}
		return self::http_error( $code, $data, $raw );
	}

	private static function http_error( $code, $data, $raw ) {
		if ( 401 === $code || 403 === $code ) {
			return new WP_Error( 'fc_mc_auth', 'Metricool refuse la connexion : vérifie le jeton API et l’identifiant du compte dans Espace client → Réglages, et que ton offre Metricool donne accès à l’API.', array( 'status' => 502 ) );
		}
		$msg = '';
		if ( is_array( $data ) ) {
			foreach ( array( 'message', 'detail', 'error', 'errorMessage', 'title' ) as $k ) {
				if ( ! empty( $data[ $k ] ) && is_string( $data[ $k ] ) ) {
					$msg = $data[ $k ];
					break;
				}
			}
			if ( ! $msg && ! empty( $data['errors'] ) ) {
				$msg = wp_json_encode( $data['errors'] );
			}
		} elseif ( is_string( $data ) ) {
			$msg = $data;
		}
		if ( ! $msg ) {
			$msg = trim( wp_strip_all_tags( mb_substr( $raw, 0, 300 ) ) );
		}
		return new WP_Error(
			'fc_mc_refused',
			'Metricool a refusé la demande (erreur ' . $code . ')' . ( '' !== $msg ? ' : ' . mb_substr( $msg, 0, 300 ) : '.' ),
			array(
				'status' => 502,
				'http'   => $code,
			)
		);
	}

	/**
	 * Marques du compte Metricool : [ { id, label, ig } ], gardées 10 minutes.
	 */
	public static function brands( $fresh = false ) {
		if ( ! self::connected() ) {
			return new WP_Error( 'fc_mc_off', 'Renseigne d’abord l’identifiant et le jeton Metricool.' );
		}
		$key = 'fc_mc_brands_' . md5( self::user_id() . '|' . self::token() );
		if ( ! $fresh ) {
			$cached = get_transient( $key );
			if ( is_array( $cached ) ) {
				return $cached;
			}
		}
		$res = self::request( 'GET', '/v2/settings/brands' );
		if ( is_wp_error( $res ) && 'fc_mc_auth' !== $res->get_error_code() ) {
			$res = self::request( 'GET', '/admin/simpleProfiles' );
		}
		if ( is_wp_error( $res ) ) {
			return $res;
		}
		$list = $res['data'];
		if ( is_array( $list ) && isset( $list['data'] ) && is_array( $list['data'] ) ) {
			$list = $list['data'];
		}
		$out = array();
		foreach ( (array) $list as $b ) {
			if ( ! is_array( $b ) ) {
				continue;
			}
			$id = absint( $b['blogId'] ?? ( $b['id'] ?? 0 ) );
			if ( ! $id ) {
				continue;
			}
			$label = '';
			foreach ( array( 'label', 'name', 'title', 'brandName' ) as $k ) {
				if ( ! empty( $b[ $k ] ) && is_string( $b[ $k ] ) ) {
					$label = $b[ $k ];
					break;
				}
			}
			$ig = '';
			foreach ( array( 'instagram', 'instagramUsername', 'instagramBusiness' ) as $k ) {
				if ( ! empty( $b[ $k ] ) && is_string( $b[ $k ] ) ) {
					$ig = ltrim( $b[ $k ], '@' );
					break;
				}
			}
			$out[] = array(
				'id'    => $id,
				'label' => $label ? $label : 'Marque n° ' . $id,
				'ig'    => $ig,
			);
		}
		usort(
			$out,
			function ( $a, $b ) {
				return strcasecmp( $a['label'], $b['label'] );
			}
		);
		set_transient( $key, $out, 10 * MINUTE_IN_SECONDS );
		return $out;
	}

	/** Adresse d'une image « normalisée » par Metricool ; l'adresse d'origine si Metricool n'en propose pas. */
	private static function normalize( $url, $blog ) {
		$res = self::request( 'GET', '/actions/normalize/image/url', array( 'url' => $url ), null, $blog );
		if ( is_wp_error( $res ) ) {
			return $url;
		}
		$d = $res['data'];
		if ( is_array( $d ) ) {
			$d = $d['url'] ?? ( $d['data'] ?? '' );
		}
		if ( null === $d ) {
			$d = trim( $res['raw'] );
		}
		return is_string( $d ) && preg_match( '#^https?://#i', $d ) ? $d : $url;
	}

	/* ---------- programmation d'un post ---------- */

	/** Ce qui compte pour savoir si un post a changé depuis sa programmation. */
	private static function fingerprint( $tile, $slides ) {
		return array(
			'date'    => (string) $tile->pdate,
			'media'   => md5( implode( ',', wp_list_pluck( $slides, 'att_id' ) ) ),
			'caption' => md5( (string) ( $tile->caption ?? '' ) ),
		);
	}

	public static function sched_of( $tile ) {
		$s = json_decode( (string) ( $tile->sched ?? '' ), true );
		return is_array( $s ) && ! empty( $s['ids'] ) ? $s : null;
	}

	/** Programmation d'un post pour la page de l'agence : quand, sur quelle marque, et ce qui a changé depuis. */
	public static function sched_js( $tile, $slides ) {
		$s = self::sched_of( $tile );
		if ( ! $s ) {
			return null;
		}
		$now     = self::fingerprint( $tile, $slides );
		$changed = array();
		foreach ( array( 'date', 'media', 'caption' ) as $k ) {
			if ( isset( $s['sig'][ $k ] ) && $s['sig'][ $k ] !== $now[ $k ] ) {
				$changed[] = $k;
			}
		}
		return array(
			'date'    => (string) $s['date'],
			'time'    => (string) $s['time'],
			'draft'   => ! empty( $s['draft'] ),
			'brand'   => (string) ( $s['brand'] ?? '' ),
			'n'       => count( (array) $s['ids'] ),
			'past'    => self::timestamp( $s['date'], $s['time'] ) <= time(),
			'changed' => $changed,
			'by'      => (string) ( $s['by'] ?? '' ),
			'planner' => self::planner( (int) $s['blog'] ),
		);
	}

	private static function timestamp( $date, $time ) {
		try {
			$d = new DateTime( $date . ' ' . $time, new DateTimeZone( self::tz() ) );
			return $d->getTimestamp();
		} catch ( Exception $e ) {
			return 0;
		}
	}

	/**
	 * Envoie un post (ou une story) à Metricool. $time : « 18:00 ». $draft : brouillon dans Metricool.
	 * Un post déjà programmé est d'abord retiré de Metricool (reprogrammation).
	 * Renvoie la trace de programmation enregistrée, ou une erreur lisible.
	 */
	public static function schedule( $tile, $time, $draft ) {
		if ( ! self::connected() ) {
			return new WP_Error( 'fc_mc_off', 'Metricool n’est pas connecté : renseigne l’identifiant et le jeton dans Espace client → Réglages.', array( 'status' => 400 ) );
		}
		$conf = self::conf( (int) $tile->feed_id );
		if ( ! $conf['blog'] ) {
			return new WP_Error( 'fc_mc_brand', 'Choisis d’abord la marque Metricool de cet espace (réglages de l’espace).', array( 'status' => 400 ) );
		}
		$story = 'story' === $tile->kind;
		if ( 'client' === $tile->kind ) {
			return new WP_Error( 'fc_mc_client', 'Ce post est publié par le client lui-même.', array( 'status' => 400 ) );
		}
		// Un post part toujours avec sa légende (une story n'en a pas).
		if ( ! $story && '' === trim( (string) ( $tile->caption ?? '' ) ) ) {
			return new WP_Error( 'fc_mc_nocaption', self::NOCAP, array( 'status' => 400 ) );
		}
		$review = FC_DB::review( (int) $tile->id );
		if ( ! $review || ! (int) $review->validated ) {
			return new WP_Error( 'fc_mc_not_ok', $story ? 'Cette story n’est pas encore validée.' : 'Ce post n’est pas encore validé.', array( 'status' => 400 ) );
		}
		$slides = FC_DB::slides_of( (int) $tile->id );
		if ( ! $slides ) {
			return new WP_Error( 'fc_mc_empty', $story ? 'Cette story n’a pas encore d’écran.' : 'Ce post n’a pas encore de visuel.', array( 'status' => 400 ) );
		}
		$time = self::clean_time( $time ) ? $time : $conf['time'];
		$at   = self::timestamp( $tile->pdate, $time );
		if ( $at <= time() + 60 ) {
			return new WP_Error( 'fc_mc_past', 'Cette date et cette heure sont déjà passées : choisis une heure plus tard, ou change la date du post.', array( 'status' => 400 ) );
		}

		// Les fichiers : l'image d'origine, ou le fichier vidéo.
		$media = array();
		foreach ( $slides as $s ) {
			$url = wp_get_attachment_url( (int) $s->att_id );
			if ( ! $url ) {
				return new WP_Error( 'fc_mc_file', 'Un visuel de ce post est introuvable sur le site : remplace-le puis réessaie.', array( 'status' => 400 ) );
			}
			$media[] = array(
				'url'   => $url,
				'video' => 'video' === $s->type,
			);
		}

		// Reprogrammation : l'ancienne version est d'abord retirée de Metricool.
		$old = self::sched_of( $tile );
		if ( $old ) {
			$gone = self::cancel( $tile );
			if ( is_wp_error( $gone ) ) {
				return $gone;
			}
		}

		$blog  = $conf['blog'];
		$posts = array();
		if ( $story ) {
			// Une story par écran, une minute d'écart : l'ordre de la séquence est respecté.
			foreach ( $media as $i => $m ) {
				$posts[] = self::payload( self::local( $at + 60 * $i ), array( $m ), 'STORY', '', $draft );
			}
		} else {
			$type    = 1 === count( $media ) && $media[0]['video'] ? 'REEL' : 'POST';
			$posts[] = self::payload( self::local( $at ), $media, $type, (string) ( $tile->caption ?? '' ), $draft );
		}

		if ( function_exists( 'set_time_limit' ) ) {
			@set_time_limit( 300 ); // phpcs:ignore WordPress.PHP.NoSilencedErrors
		}
		$ids   = array();
		$warn  = '';
		$sent  = 0;
		$error = null;
		foreach ( $posts as $body ) {
			$body['media'] = array_map(
				function ( $m ) use ( $blog ) {
					return $m['video'] ? $m['url'] : self::normalize( $m['url'], $blog );
				},
				$body['media']
			);
			$res = self::request( 'POST', '/v2/scheduler/posts', array(), $body, $blog );
			if ( is_wp_error( $res ) ) {
				$error = $res;
				break;
			}
			$d  = is_array( $res['data'] ) ? $res['data'] : array();
			$d  = isset( $d['data'] ) && is_array( $d['data'] ) ? $d['data'] : $d;
			$id = $d['id'] ?? ( $d['postId'] ?? null );
			if ( null === $id || '' === $id ) {
				$error = new WP_Error( 'fc_mc_noid', 'Metricool n’a pas confirmé la programmation : vérifie ton planning Metricool avant de réessayer.', array( 'status' => 502 ) );
				break;
			}
			$ids[] = array(
				'id'   => is_numeric( $id ) ? (int) $id : (string) $id,
				'uuid' => isset( $d['uuid'] ) ? (string) $d['uuid'] : null,
			);
			if ( isset( $d['media'] ) && is_array( $d['media'] ) && ! $d['media'] ) {
				$warn = 'Metricool a enregistré le post sans ses visuels : vérifie-le dans ton planning Metricool.';
			}
			$sent++;
		}

		if ( $error && ! $ids ) {
			FC_DB::update_tile( (int) $tile->id, array( 'sched' => null ) );
			return $error;
		}
		$rec = array(
			'ids'   => $ids,
			'blog'  => $blog,
			'brand' => self::brand_name( $conf ),
			'date'  => (string) $tile->pdate,
			'time'  => $time,
			'draft' => (bool) $draft,
			'by'    => FC_DB::person_name( wp_get_current_user() ),
			'at'    => time(),
			'sig'   => self::fingerprint( $tile, $slides ),
		);
		if ( $error ) {
			$rec['sig']['media'] = 'partiel'; // la fiche signalera la story comme à reprogrammer.
		}
		FC_DB::update_tile( (int) $tile->id, array( 'sched' => wp_json_encode( $rec ) ) );
		if ( $error ) {
			// Une partie des écrans est partie : on le dit, la fiche propose de reprogrammer.
			return new WP_Error( 'fc_mc_partial', $sent . ' écran' . ( $sent > 1 ? 's' : '' ) . ' sur ' . count( $posts ) . ' programmé' . ( $sent > 1 ? 's' : '' ) . '. ' . $error->get_error_message(), array( 'status' => 502 ) );
		}
		return array(
			'sched' => $rec,
			'warn'  => $warn,
		);
	}

	/** « 2026-12-18T18:00:00 » dans le fuseau des publications. */
	private static function local( $ts ) {
		$d = new DateTime( '@' . (int) $ts );
		$d->setTimezone( new DateTimeZone( self::tz() ) );
		return $d->format( 'Y-m-d\\TH:i:00' );
	}

	private static function payload( $when, $media, $type, $text, $draft ) {
		$ig = array( 'type' => $type );
		if ( 'REEL' === $type ) {
			$ig['showReelOnFeed'] = true;
		}
		return array(
			'publicationDate' => array(
				'dateTime' => $when,
				'timezone' => self::tz(),
			),
			'text'            => mb_substr( (string) $text, 0, self::MAX_TEXT ),
			'providers'       => array( array( 'network' => 'instagram' ) ),
			'autoPublish'     => true,
			'draft'           => (bool) $draft,
			'media'           => $media,
			'instagramData'   => $ig,
		);
	}

	/**
	 * Retire un post de Metricool (s'il n'est pas encore publié) et efface sa trace.
	 * true : fait ; null : rien n'était programmé ; WP_Error : Metricool a refusé.
	 */
	public static function cancel( $tile ) {
		$s = self::sched_of( $tile );
		if ( ! $s ) {
			return null;
		}
		$future = self::timestamp( $s['date'], $s['time'] ) > time();
		if ( $future && ! self::connected() ) {
			return new WP_Error( 'fc_mc_off', 'Metricool n’est plus connecté : retire ce post de ton planning Metricool toi-même.', array( 'status' => 400 ) );
		}
		if ( $future ) {
			foreach ( (array) $s['ids'] as $p ) {
				$id  = is_array( $p ) ? ( $p['id'] ?? '' ) : $p;
				$res = self::request( 'DELETE', '/v2/scheduler/posts/' . rawurlencode( (string) $id ), array(), null, (int) $s['blog'] );
				if ( is_wp_error( $res ) && 404 !== (int) ( $res->get_error_data()['http'] ?? 0 ) ) {
					return $res;
				}
			}
		}
		FC_DB::update_tile( (int) $tile->id, array( 'sched' => null ) );
		return true;
	}
}
