<?php
/**
 * Storrito : programmer les stories validées sur Instagram avec leurs stickers (lien, mention, sondage, musique…).
 * Réservé à l'agence, comme Metricool. Le client voit seulement les stickers posés sur ses stories.
 *
 * - Espace client → Réglages : adresse de l'API et jeton (Storrito → API Credentials). Le jeton reste sur le serveur.
 * - Réglages de chaque espace : le compte Instagram connecté à Storrito qui publie ses stories.
 * - Chaque écran d'une story garde ses stickers (colonne « stickers » des visuels).
 * - Une story programmée garde la trace de sa programmation dans la même colonne que Metricool (« sched », via = storrito).
 */

defined( 'ABSPATH' ) || exit;

class FC_Storrito {

	const TIME      = '12:00';
	const MAX_ITEMS = 8;   // stickers par écran.
	const MAX_PEOPLE = 20; // personnes mentionnées par story (limite d'Instagram).
	const VIDEO_MAX = 60;  // secondes.

	/** Stickers : nom en français, élément Storrito, designs possibles. */
	const TYPES = array(
		'link'      => array( 'lien', 'insta-link', array( 'default', 'gray', 'black', 'rainbow', 'invisible' ) ),
		'mention'   => array( 'mention', 'insta-mention', array( 'default', 'gray', 'rainbow', 'invisible' ) ),
		'group'     => array( 'mention de groupe', 'insta-group-mention', array() ),
		'hashtag'   => array( 'hashtag', 'insta-hashtag', array( 'default', 'gray', 'rainbow', 'invisible' ) ),
		'location'  => array( 'lieu', 'insta-location', array( 'default', 'gray', 'rainbow' ) ),
		'poll'      => array( 'sondage', 'insta-poll', array() ),
		'question'  => array( 'question', 'insta-question', array() ),
		'quiz'      => array( 'quiz', 'insta-quiz', array() ),
		'countdown' => array( 'compte à rebours', 'insta-countdown', array() ),
		'slider'    => array( 'curseur emoji', 'insta-emoji-slider', array() ),
		'music'     => array( 'musique', 'insta-music', array( 'simple', 'album-art', 'vinyl', 'invisible' ) ),
	);

	const POLL_COLORS      = array( 'black', 'pink', 'lavender', 'purple', 'orange', 'green', 'blue' );
	const QUESTION_COLORS  = array( 'white', 'black', 'pink', 'lavender', 'purple', 'orange', 'green', 'blue' );
	const COUNTDOWN_COLORS = array( 'black', 'white', 'purple', 'red', 'orange', 'yellow', 'green', 'blue' );

	/** Zone visible d'une story (1080 × 1920) : Instagram recouvre le haut et le bas. */
	const SAFE = array( 60, 250, 1020, 1620 );

	/* ---------- réglages ---------- */

	/**
	 * Adresse de l'API : « https://<compte>.storrito.com/api/v1 », quelle que soit la forme collée
	 * (avec ou sans https://, /api/v1, nom de procédure). null : ce n'est pas une adresse Storrito.
	 */
	public static function clean_base( $v ) {
		$v = trim( (string) $v );
		if ( '' === $v ) {
			return '';
		}
		if ( ! preg_match( '#^[a-z]+://#i', $v ) ) {
			$v = 'https://' . $v;
		}
		$host = strtolower( (string) wp_parse_url( $v, PHP_URL_HOST ) );
		return preg_match( '/^[a-z0-9-]+\.storrito\.com$/', $host ) ? 'https://' . $host . '/api/v1' : null;
	}

	/** Adresse de l'API (filtre fc_storrito_api : utile pour les tests). */
	public static function base() {
		return untrailingslashit( (string) apply_filters( 'fc_storrito_api', (string) get_option( 'fc_st_base', '' ) ) );
	}

	public static function token() {
		return trim( (string) get_option( 'fc_st_token', '' ) );
	}

	public static function connected() {
		return '' !== self::token() && '' !== self::base();
	}

	/**
	 * Réglages Storrito d'un espace : user, le compte Instagram qui publie ('' : aucun, les stories passent par Metricool) ;
	 * fb : partager aussi en story Facebook (dernier choix) ; time : heure par défaut ;
	 * acc : ce qu'on sait du compte au dernier relevé (stickers refusés, pages Facebook).
	 */
	public static function conf( $feed_id ) {
		$m    = FC_DB::get_meta( (int) $feed_id, 'storrito', array() );
		$m    = is_array( $m ) ? $m : array();
		$time = FC_Metricool::clean_time( $m['time'] ?? '' );
		return array(
			'user' => self::clean_user( $m['user'] ?? '' ) ?? '',
			'fb'   => ! empty( $m['fb'] ),
			'time' => $time ? $time : self::TIME,
			'acc'  => isset( $m['acc'] ) && is_array( $m['acc'] ) ? $m['acc'] : null,
		);
	}

	public static function save_conf( $feed_id, $user, $time, $fb = null ) {
		$old  = self::conf( $feed_id );
		$user = self::clean_user( $user ) ?? '';
		$same = $user === $old['user'];
		FC_DB::set_meta(
			(int) $feed_id,
			'storrito',
			array(
				'user' => $user,
				'fb'   => null === $fb ? ( $same && $old['fb'] ) : (bool) $fb,
				'time' => FC_Metricool::clean_time( $time ) ? $time : self::TIME,
				'acc'  => $same ? $old['acc'] : null,
			)
		);
	}

	private static function patch_conf( $feed_id, $patch ) {
		$m = FC_DB::get_meta( (int) $feed_id, 'storrito', array() );
		FC_DB::set_meta( (int) $feed_id, 'storrito', array_merge( is_array( $m ) ? $m : array(), $patch ) );
	}

	/** Le compte Instagram choisi pour l'espace, si Storrito est connecté. */
	public static function active( $feed_id ) {
		return self::connected() && '' !== self::conf( $feed_id )['user'];
	}

	/** Nom d'utilisateur Instagram : lettres, chiffres, point et tiret bas, sans @. null : invalide. */
	public static function clean_user( $v ) {
		$v = ltrim( trim( (string) $v ), '@' );
		return preg_match( '/^[A-Za-z0-9._]{1,30}$/', $v ) ? $v : null;
	}

	/* ---------- échanges avec Storrito ---------- */

	/**
	 * Appelle une procédure de l'API (POST JSON, jeton Bearer).
	 * Storrito occupé (429, 502, 503, 504) : nouvel essai 2 à 3 s plus tard. $retry_net : un nouvel essai si la réponse n'arrive pas
	 * (sans risque : chaque story a son identifiant, Storrito ne la crée pas deux fois).
	 */
	private static function request( $proc, $body = null, $timeout = 30, $retry_net = false ) {
		$args = array(
			'method'  => 'POST',
			'timeout' => $timeout,
			'headers' => array(
				'Authorization' => 'Bearer ' . self::token(),
				'Content-Type'  => 'application/json',
				'Accept'        => 'application/json',
			),
			'body'    => wp_json_encode( $body ? $body : new stdClass() ),
		);
		$url = self::base() . '/' . $proc;
		for ( $try = 0; ; $try++ ) {
			$res = wp_remote_post( $url, $args );
			if ( is_wp_error( $res ) ) {
				if ( $retry_net && $try < 1 ) {
					continue;
				}
				return new WP_Error( 'fc_st_network', 'Storrito ne répond pas pour le moment (' . $res->get_error_message() . '). Réessaie dans un instant.', array( 'status' => 502 ) );
			}
			$code = (int) wp_remote_retrieve_response_code( $res );
			if ( in_array( $code, array( 429, 502, 503, 504 ), true ) && $try < 2 ) {
				$wait = (int) wp_remote_retrieve_header( $res, 'retry-after' );
				usleep( ( $wait > 0 && $wait <= 5 ? $wait * 1000 : 2000 + wp_rand( 0, 999 ) ) * 1000 );
				continue;
			}
			break;
		}
		$raw  = (string) wp_remote_retrieve_body( $res );
		$data = json_decode( $raw, true );
		if ( $code >= 200 && $code < 300 && is_array( $data ) ) {
			return $data;
		}
		return self::http_error( $code, $data, $raw );
	}

	private static function http_error( $code, $data, $raw ) {
		if ( 401 === $code || 403 === $code ) {
			return new WP_Error( 'fc_st_auth', 'Storrito refuse la connexion : vérifie l’adresse de l’API et le jeton dans Espace client → Réglages.', array( 'status' => 502 ) );
		}
		$msg = '';
		if ( is_array( $data ) ) {
			$msg = (string) ( $data['errorMessage'] ?? ( $data['message'] ?? '' ) );
			if ( ! empty( $data['validationErrorExplanation'] ) && is_string( $data['validationErrorExplanation'] ) ) {
				$msg = trim( $msg . ' (' . $data['validationErrorExplanation'] . ')' );
			}
		}
		if ( '' === $msg ) {
			$msg = trim( wp_strip_all_tags( mb_substr( $raw, 0, 300 ) ) );
		}
		if ( 429 === $code ) {
			$msg = 'trop de demandes à la fois, ou plus de 100 stories en 24 heures sur ce compte. ' . $msg;
		}
		return new WP_Error(
			'fc_st_refused',
			'Storrito a refusé la demande (erreur ' . $code . ')' . ( '' !== $msg ? ' : ' . mb_substr( $msg, 0, 400 ) : '.' ),
			array(
				'status' => 502,
				'http'   => $code,
			)
		);
	}

	private static function cache_key() {
		return 'fc_st_users_' . md5( self::base() . '|' . self::token() );
	}

	/**
	 * Comptes Instagram connectés à Storrito : [ { user, fb: [ { id, name } ], unsupported: [ 'quiz'… ] | null } ], gardés 10 minutes.
	 * unsupported : stickers qu'Instagram ne propose pas à ce compte (null : Storrito ne le sait pas encore).
	 */
	public static function accounts( $fresh = false, $timeout = 25 ) {
		if ( ! self::connected() ) {
			return new WP_Error( 'fc_st_off', 'Renseigne d’abord l’adresse de l’API et le jeton Storrito.' );
		}
		$key = self::cache_key();
		if ( ! $fresh ) {
			$cached = get_transient( $key );
			if ( is_array( $cached ) ) {
				return $cached;
			}
		}
		$res = self::request( 'list-instagram-users', null, $timeout );
		if ( is_wp_error( $res ) ) {
			set_transient( 'fc_st_fail', 1, 5 * MINUTE_IN_SECONDS );
			return $res;
		}
		delete_transient( 'fc_st_fail' );
		$by_el = array();
		foreach ( self::TYPES as $t => $d ) {
			$by_el[ $d[1] ] = $t;
		}
		$out = array();
		foreach ( (array) ( $res['instagramUsers'] ?? array() ) as $u ) {
			$name = is_array( $u ) ? self::clean_user( $u['instagramUsername'] ?? '' ) : null;
			if ( ! $name ) {
				continue;
			}
			$fb = array();
			foreach ( (array) ( $u['facebookDestinations'] ?? array() ) as $d ) {
				if ( is_array( $d ) && isset( $d['facebookDestinationId'] ) && is_scalar( $d['facebookDestinationId'] ) ) {
					$fb[] = array(
						'id'   => (string) $d['facebookDestinationId'],
						'name' => sanitize_text_field( (string) ( $d['facebookDestinationName'] ?? '' ) ),
					);
				}
			}
			$uns = null;
			if ( isset( $u['unsupportedStickers'] ) && is_array( $u['unsupportedStickers'] ) ) {
				$uns = array();
				foreach ( $u['unsupportedStickers'] as $el ) {
					if ( is_string( $el ) && isset( $by_el[ $el ] ) ) {
						$uns[] = $by_el[ $el ];
					}
				}
			}
			$out[] = array(
				'user'        => $name,
				'fb'          => $fb,
				'unsupported' => $uns,
			);
		}
		usort(
			$out,
			function ( $a, $b ) {
				return strcasecmp( $a['user'], $b['user'] );
			}
		);
		set_transient( $key, $out, 10 * MINUTE_IN_SECONDS );
		return $out;
	}

	/**
	 * Ce qu'on sait du compte de l'espace : la liste gardée 10 minutes, sinon le dernier relevé de l'espace ($remote : demande à Storrito).
	 * null : compte inconnu (pas encore relevé, ou plus connecté à Storrito).
	 */
	public static function account( $feed_id, $remote = false, $timeout = 25 ) {
		$c = self::conf( $feed_id );
		if ( '' === $c['user'] ) {
			return null;
		}
		$list = $remote ? self::accounts( false, $timeout ) : ( self::connected() ? get_transient( self::cache_key() ) : false );
		if ( is_array( $list ) ) {
			foreach ( $list as $a ) {
				if ( 0 === strcasecmp( $a['user'], $c['user'] ) ) {
					if ( $a !== $c['acc'] ) {
						self::patch_conf( $feed_id, array( 'acc' => $a ) );
					}
					return $a;
				}
			}
			return null;
		}
		return $c['acc'];
	}

	/** Ce que la page de l'agence reçoit (jamais le jeton). Rien pour un client, ni si Storrito n'est pas connecté. */
	public static function boot( $feed_id ) {
		if ( ! current_user_can( 'fc_manage' ) || ! self::connected() ) {
			return null;
		}
		$c = self::conf( $feed_id );
		if ( '' === $c['user'] ) {
			return array(
				'on'    => false,
				'setup' => FC_Admin::url( array( 'edit' => (int) $feed_id ) ) . '#fc-st-user',
			);
		}
		$acc = self::account( $feed_id );
		if ( null === $acc && ! get_transient( 'fc_st_fail' ) ) {
			$acc = self::account( $feed_id, true, 6 );
		}
		return array(
			'on'          => true,
			'user'        => $c['user'],
			'time'        => $c['time'],
			'fb'          => $c['fb'],
			'fbName'      => $acc && $acc['fb'] ? $acc['fb'][0]['name'] : '',
			'fbAvail'     => $acc ? (bool) $acc['fb'] : null,
			'unsupported' => $acc && is_array( $acc['unsupported'] ) ? $acc['unsupported'] : array(),
			'setup'       => FC_Admin::url( array( 'edit' => (int) $feed_id ) ) . '#fc-st-user',
		);
	}

	/* ---------- stickers d'un écran ---------- */

	private static function text( $v, $max ) {
		$v = trim( preg_replace( '/\s+/u', ' ', sanitize_text_field( is_scalar( $v ) ? (string) $v : '' ) ) );
		return mb_substr( $v, 0, $max );
	}

	private static function pick( $v, $list ) {
		return in_array( $v, $list, true ) ? $v : $list[0];
	}

	private static function options( $v ) {
		$out = array();
		foreach ( (array) $v as $o ) {
			$o = self::text( $o, 30 );
			if ( '' !== $o ) {
				$out[] = $o;
			}
		}
		return array_slice( $out, 0, 4 );
	}

	private static function color( $v, $default ) {
		return is_string( $v ) && preg_match( '/^#[0-9a-f]{6}$/i', $v ) ? strtolower( $v ) : $default;
	}

	/** Un sticker reçu de la page, nettoyé. WP_Error avec un message lisible s'il est incomplet. */
	private static function clean_item( $s, $n ) {
		$t = is_array( $s ) && isset( $s['t'] ) && is_string( $s['t'] ) ? $s['t'] : '';
		if ( ! isset( self::TYPES[ $t ] ) ) {
			return new WP_Error( 'fc_st_sticker', 'Sticker inconnu.', array( 'status' => 400 ) );
		}
		$name = self::TYPES[ $t ][0];
		$bad  = function ( $why ) use ( $name, $n ) {
			return new WP_Error( 'fc_st_sticker', 'Sticker ' . $n . ' (' . $name . ') : ' . $why, array( 'status' => 400 ) );
		};
		$o = array( 't' => $t );
		if ( self::TYPES[ $t ][2] ) {
			$o['design'] = self::pick( $s['design'] ?? '', self::TYPES[ $t ][2] );
		}
		switch ( $t ) {
			case 'link':
				$url = esc_url_raw( trim( (string) ( $s['url'] ?? '' ) ), array( 'http', 'https' ) );
				$host = (string) wp_parse_url( $url, PHP_URL_HOST );
				if ( '' === $url || ! preg_match( '/^[^.\s]+(\.[^.\s]+)+$/', $host ) ) {
					return $bad( 'l’adresse du lien doit commencer par https://.' );
				}
				$o['url']  = mb_substr( $url, 0, 2000 );
				$o['text'] = self::text( $s['text'] ?? '', 40 );
				if ( '' === $o['text'] ) {
					$o['text'] = mb_substr( preg_replace( '/^www\./i', '', $host ), 0, 40 ); // sinon Storrito écrit « Link ».
				}
				break;
			case 'mention':
				$u = self::clean_user( $s['user'] ?? '' );
				if ( ! $u ) {
					return $bad( 'écris le nom du compte Instagram, sans espace (lettres, chiffres, point, tiret bas).' );
				}
				$o['user'] = $u;
				break;
			case 'group':
				$users = array();
				foreach ( (array) ( $s['users'] ?? array() ) as $u ) {
					$u = self::clean_user( $u );
					if ( $u && ! in_array( strtolower( $u ), array_map( 'strtolower', $users ), true ) ) {
						$users[] = $u;
					}
				}
				if ( count( $users ) < 2 || count( $users ) > 20 ) {
					return $bad( 'de 2 à 20 comptes Instagram différents.' );
				}
				$o['users'] = $users;
				break;
			case 'hashtag':
				$tag = ltrim( trim( (string) ( $s['tag'] ?? '' ) ), '#' );
				if ( ! preg_match( '/^[\p{L}\p{N}_]{1,60}$/u', $tag ) ) {
					return $bad( 'un hashtag s’écrit d’un seul mot, sans espace ni ponctuation.' );
				}
				$o['tag'] = $tag;
				break;
			case 'location':
				$o['name'] = self::text( $s['name'] ?? '', 80 );
				if ( '' === $o['name'] ) {
					return $bad( 'écris le nom du lieu.' );
				}
				$lid = preg_replace( '/\D/', '', (string) ( $s['lid'] ?? '' ) );
				if ( '' !== $lid ) {
					$o['lid'] = mb_substr( $lid, 0, 30 );
				}
				break;
			case 'poll':
				$o['q']     = self::text( $s['q'] ?? '', 80 );
				$o['opts']  = self::options( $s['opts'] ?? array() );
				$o['color'] = self::pick( $s['color'] ?? '', self::POLL_COLORS );
				if ( count( $o['opts'] ) < 2 ) {
					return $bad( 'il faut au moins deux réponses.' );
				}
				break;
			case 'question':
				$o['q']     = self::text( $s['q'] ?? '', 80 );
				$o['color'] = self::pick( $s['color'] ?? '', self::QUESTION_COLORS );
				break;
			case 'quiz':
				$o['q']    = self::text( $s['q'] ?? '', 80 );
				$o['opts'] = self::options( $s['opts'] ?? array() );
				if ( '' === $o['q'] ) {
					return $bad( 'écris la question.' );
				}
				if ( count( $o['opts'] ) < 2 ) {
					return $bad( 'il faut au moins deux réponses.' );
				}
				$ok       = (int) ( $s['ok'] ?? 0 );
				$o['ok']  = $ok >= 0 && $ok < count( $o['opts'] ) ? $ok : 0;
				break;
			case 'countdown':
				$o['title'] = self::text( $s['title'] ?? '', 30 );
				$end        = (string) ( $s['end'] ?? '' );
				if ( ! preg_match( '/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/', $end ) || ! self::end_ts( $end ) ) {
					return $bad( 'choisis la date et l’heure de fin.' );
				}
				$o['end']   = $end;
				$o['color'] = self::pick( $s['color'] ?? '', self::COUNTDOWN_COLORS );
				break;
			case 'slider':
				$o['q']      = self::text( $s['q'] ?? '', 80 );
				$emoji       = trim( wp_strip_all_tags( (string) ( $s['emoji'] ?? '' ) ) );
				$o['emoji']  = '' !== $emoji ? mb_substr( $emoji, 0, 12 ) : '😍';
				$o['color']  = self::color( $s['color'] ?? '', '#ffffff' );
				$o['tcolor'] = self::color( $s['tcolor'] ?? '', '#000000' );
				break;
			case 'music':
				$o['search'] = self::text( $s['search'] ?? '', 100 );
				if ( '' === $o['search'] ) {
					return $bad( 'écris le titre et l’artiste de la chanson.' );
				}
				break;
		}
		// Placement libre : le centre du sticker, en pixels de la story (1080 × 1920), dans la zone visible.
		if ( isset( $s['x'], $s['y'] ) && is_numeric( $s['x'] ) && is_numeric( $s['y'] ) ) {
			$o['x'] = (int) min( self::SAFE[2], max( self::SAFE[0], round( $s['x'] ) ) );
			$o['y'] = (int) min( self::SAFE[3], max( self::SAFE[1], round( $s['y'] ) ) );
		}
		// Zone cliquable invisible : sa taille (120 à 1000 px de côté).
		if ( 'invisible' === ( $o['design'] ?? '' ) ) {
			$o['w'] = (int) min( 1000, max( 120, (int) ( $s['w'] ?? 600 ) ) );
			$o['h'] = (int) min( 1000, max( 120, (int) ( $s['h'] ?? 160 ) ) );
		}
		return $o;
	}

	/**
	 * Les stickers d'un écran : { pos: top|center|bottom, items: [ … ] }. null : aucun sticker.
	 * WP_Error : un sticker est incomplet (le message dit lequel).
	 */
	public static function clean_stickers( $raw ) {
		if ( ! is_array( $raw ) ) {
			return null;
		}
		$items = array();
		$music = 0;
		$people = 0;
		foreach ( array_values( (array) ( $raw['items'] ?? array() ) ) as $i => $s ) {
			if ( count( $items ) >= self::MAX_ITEMS ) {
				return new WP_Error( 'fc_st_many', self::MAX_ITEMS . ' stickers au plus par écran.', array( 'status' => 400 ) );
			}
			$o = self::clean_item( $s, $i + 1 );
			if ( is_wp_error( $o ) ) {
				return $o;
			}
			if ( 'music' === $o['t'] && ++$music > 1 ) {
				return new WP_Error( 'fc_st_music', 'Une seule musique par écran.', array( 'status' => 400 ) );
			}
			$people += 'mention' === $o['t'] ? 1 : ( 'group' === $o['t'] ? count( $o['users'] ) : 0 );
			$items[] = $o;
		}
		if ( $people > self::MAX_PEOPLE ) {
			return new WP_Error( 'fc_st_people', 'Instagram accepte 20 personnes mentionnées au plus par écran (il y en a ' . $people . ').', array( 'status' => 400 ) );
		}
		if ( ! $items ) {
			return null;
		}
		return array(
			'pos'   => self::pick( $raw['pos'] ?? '', array( 'bottom', 'center', 'top' ) ),
			'items' => $items,
		);
	}

	/** Les stickers enregistrés avec un écran (null : aucun). */
	public static function stickers_of( $slide ) {
		$s = json_decode( (string) ( $slide->stickers ?? '' ), true );
		return is_array( $s ) && ! empty( $s['items'] ) ? $s : null;
	}

	/** Fin d'un compte à rebours (« 2027-01-15T18:00 », heure du site) en horodatage. */
	private static function end_ts( $end ) {
		try {
			$d = new DateTime( str_replace( 'T', ' ', $end ), new DateTimeZone( FC_Metricool::tz() ) );
			return $d->getTimestamp();
		} catch ( Exception $e ) {
			return 0;
		}
	}

	/* ---------- la story envoyée à Storrito ---------- */

	private static function attrs( $a ) {
		$out = '';
		foreach ( $a as $k => $v ) {
			if ( null !== $v && '' !== $v ) {
				$out .= ' ' . $k . '="' . esc_attr( (string) $v ) . '"';
			}
		}
		return $out;
	}

	/** Un sticker en HTML (composants <insta-*> de Storrito). */
	private static function sticker_html( $s ) {
		$el     = self::TYPES[ $s['t'] ][1];
		$design = isset( $s['design'] ) && 'default' !== $s['design'] && 'simple' !== $s['design'] ? $s['design'] : null;
		$opts   = isset( $s['opts'] ) ? wp_json_encode( $s['opts'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES ) : null;
		switch ( $s['t'] ) {
			case 'link':
				$a = array( 'url' => $s['url'], 'text' => $s['text'] ? $s['text'] : null, 'design' => $design );
				break;
			case 'mention':
				$a = array( 'username' => $s['user'], 'design' => $design );
				break;
			case 'group':
				$a = array( 'usernames' => implode( ',', $s['users'] ) );
				break;
			case 'hashtag':
				$a = array( 'hashtag' => $s['tag'], 'design' => $design );
				break;
			case 'location':
				$a = array( 'location' => $s['name'], 'location-id' => $s['lid'] ?? null, 'design' => $design );
				break;
			case 'poll':
				$a = array( 'question' => $s['q'], 'options' => $opts, 'color' => $s['color'] );
				break;
			case 'question':
				$a = array( 'question' => $s['q'], 'color' => $s['color'] );
				break;
			case 'quiz':
				$a = array( 'question' => $s['q'], 'options' => $opts, 'correct-answer' => (string) $s['ok'] );
				break;
			case 'countdown':
				$end = new DateTime( '@' . self::end_ts( $s['end'] ) );
				$a   = array( 'title' => $s['title'], 'end-time' => $end->format( 'Y-m-d\TH:i:s\Z' ), 'color' => $s['color'] );
				break;
			case 'slider':
				$a = array( 'question' => $s['q'], 'emoji' => $s['emoji'], 'color' => $s['color'], 'text-color' => $s['tcolor'] );
				break;
			default: // music
				$a = array( 'search-term' => $s['search'], 'design' => $design );
		}
		if ( isset( $s['w'], $s['h'] ) ) {
			$a['style'] = 'width:' . (int) $s['w'] . 'px;height:' . (int) $s['h'] . 'px';
		}
		return '<' . $el . self::attrs( $a ) . '></' . $el . '>';
	}

	/**
	 * La page d'un écran : le visuel en fond (image recadrée en 9:16, ou vidéo), les stickers en colonne
	 * dans la zone visible (en haut, au milieu ou en bas), ceux placés à la main centrés sur leur point.
	 */
	public static function story_html( $slide, $stk ) {
		$video = 'video' === $slide->type;
		$url   = wp_get_attachment_url( (int) $slide->att_id );
		$html  = '<insta-story' . ( $video ? self::attrs( array( 'src' => $url ) ) : '' ) . '>';
		if ( ! $video ) {
			$html .= '<img src="' . esc_url( $url ) . '" alt="" style="position:absolute;top:0;left:0;width:100%;height:100%;object-fit:cover">';
		}
		$col  = '';
		$free = '';
		foreach ( $stk ? $stk['items'] : array() as $s ) {
			if ( isset( $s['x'], $s['y'] ) ) {
				// Un conteneur sans taille centré sur le point : le sticker déborde autant de chaque côté, sans transformation.
				$free .= '<div style="position:absolute;left:' . (int) $s['x'] . 'px;top:' . (int) $s['y'] . 'px;width:0;height:0;display:flex;align-items:center;justify-content:center">' . self::sticker_html( $s ) . '</div>';
			} else {
				$col .= self::sticker_html( $s );
			}
		}
		if ( '' !== $col ) {
			$justify = array(
				'top'    => 'flex-start',
				'center' => 'center',
				'bottom' => 'flex-end',
			)[ $stk['pos'] ];
			$html   .= '<div style="position:absolute;top:0;left:0;width:100%;height:100%;box-sizing:border-box;padding:300px 60px;display:flex;flex-direction:column;align-items:center;gap:40px;justify-content:' . $justify . '">' . $col . '</div>';
		}
		return $html . $free . '</insta-story>';
	}

	/* ---------- programmation ---------- */

	/** Ce qui compte pour savoir si une story a changé depuis sa programmation. */
	private static function fingerprint( $tile, $slides ) {
		return array(
			'date'     => (string) $tile->pdate,
			'media'    => md5( implode( ',', wp_list_pluck( $slides, 'att_id' ) ) ),
			'stickers' => md5( implode( '|', array_map( function ( $s ) {
				return (string) ( $s->stickers ?? '' );
			}, $slides ) ) ),
		);
	}

	/** Programmation d'une story pour la page de l'agence. $s : la trace enregistrée. */
	public static function sched_js( $tile, $slides, $s ) {
		$now     = self::fingerprint( $tile, $slides );
		$changed = array();
		foreach ( array( 'date', 'media', 'stickers' ) as $k ) {
			if ( isset( $s['sig'][ $k ] ) && $s['sig'][ $k ] !== $now[ $k ] ) {
				$changed[] = $k;
			}
		}
		$screens = array();
		foreach ( (array) $s['ids'] as $i => $p ) {
			$screens[] = array(
				'status'  => (string) ( $p['status'] ?? 'scheduled' ),
				'preview' => isset( $p['preview'] ) ? (string) $p['preview'] : null,
				'error'   => isset( $p['error'] ) ? (string) $p['error'] : null,
			);
		}
		return array(
			'via'     => 'storrito',
			'date'    => (string) $s['date'],
			'time'    => (string) $s['time'],
			'user'    => (string) ( $s['user'] ?? '' ),
			'fb'      => ! empty( $s['fb'] ),
			'n'       => count( (array) $s['ids'] ),
			'past'    => self::ts( $s['date'], $s['time'] ) <= time(),
			'changed' => $changed,
			'by'      => (string) ( $s['by'] ?? '' ),
			'screens' => $screens,
			'checked' => (int) ( $s['checked'] ?? 0 ),
			'warn'    => isset( $s['warn'] ) ? (string) $s['warn'] : '',
		);
	}

	private static function ts( $date, $time ) {
		try {
			$d = new DateTime( $date . ' ' . $time, new DateTimeZone( FC_Metricool::tz() ) );
			return $d->getTimestamp();
		} catch ( Exception $e ) {
			return 0;
		}
	}

	/** Les stickers qu'Instagram ne propose pas au compte, parmi ceux de la story : « quiz », « musique »… */
	private static function refused( $slides, $acc ) {
		$no = $acc && is_array( $acc['unsupported'] ) ? $acc['unsupported'] : array();
		$out = array();
		foreach ( $slides as $sl ) {
			$stk = self::stickers_of( $sl );
			foreach ( $stk ? $stk['items'] : array() as $s ) {
				if ( in_array( $s['t'], $no, true ) ) {
					$out[ $s['t'] ] = self::TYPES[ $s['t'] ][0];
				}
			}
		}
		return array_values( $out );
	}

	/**
	 * Programme une story validée sur Storrito : un envoi par écran, une minute d'écart.
	 * $time : « 18:00 » ; $fb : partager aussi en story Facebook (null : le dernier choix de l'espace).
	 * $screen : null, tous les écrans d'un coup ; sinon l'écran n° $screen seulement (la page les envoie un par un :
	 * Storrito peut mettre une minute par écran, une seule requête trop longue serait coupée par certains hébergements).
	 * L'écran 0 vérifie toute la story et retire d'abord l'ancienne programmation (Storrito ou Metricool) ;
	 * les suivants reprennent l'heure et le choix Facebook de l'écran 0.
	 * Renvoie [ sched, warn, warns, next ] (next : prochain écran à envoyer, null à la fin) ou une erreur lisible.
	 */
	public static function schedule( $tile, $time, $fb = null, $screen = null ) {
		if ( ! self::connected() ) {
			return new WP_Error( 'fc_st_off', 'Storrito n’est pas connecté : renseigne l’adresse de l’API et le jeton dans Espace client → Réglages.', array( 'status' => 400 ) );
		}
		$conf = self::conf( (int) $tile->feed_id );
		if ( '' === $conf['user'] ) {
			return new WP_Error( 'fc_st_user', 'Choisis d’abord le compte Instagram (Storrito) de cet espace, dans ses réglages.', array( 'status' => 400 ) );
		}
		if ( 'story' !== $tile->kind ) {
			return new WP_Error( 'fc_st_kind', 'Storrito ne programme que les stories.', array( 'status' => 400 ) );
		}
		$review = FC_DB::review( (int) $tile->id );
		if ( ! $review || ! (int) $review->validated ) {
			return new WP_Error( 'fc_st_not_ok', 'Cette story n’est pas encore validée.', array( 'status' => 400 ) );
		}
		$slides = FC_DB::slides_of( (int) $tile->id );
		if ( ! $slides ) {
			return new WP_Error( 'fc_st_empty', 'Cette story n’a pas encore d’écran.', array( 'status' => 400 ) );
		}
		$total = count( $slides );
		$from  = null === $screen ? 0 : (int) $screen;
		$to    = null === $screen ? $total - 1 : (int) $screen;
		if ( $from < 0 || $from >= $total ) {
			return new WP_Error( 'fc_st_screen', 'Cet écran n’existe plus : relance la programmation.', array( 'status' => 400 ) );
		}
		$rec = null;
		if ( $from > 0 ) {
			// Suite d'une programmation écran par écran : elle doit en être exactement là.
			$rec = FC_Metricool::sched_of( $tile );
			if ( ! $rec || 'storrito' !== ( $rec['via'] ?? '' ) || empty( $rec['run'] ) || count( (array) $rec['ids'] ) !== $from || (string) $rec['date'] !== (string) $tile->pdate ) {
				return new WP_Error( 'fc_st_seq', 'La programmation a été interrompue (la story a changé entre-temps) : relance-la.', array( 'status' => 409 ) );
			}
			$time = $rec['time'];
			$fb   = ! empty( $rec['fb'] );
		}
		$time = FC_Metricool::clean_time( $time ) ? $time : $conf['time'];
		$at   = self::ts( $tile->pdate, $time );
		if ( 0 === $from && $at <= time() + 60 ) {
			return new WP_Error( 'fc_st_past', 'Cette date et cette heure sont déjà passées : choisis une heure plus tard, ou change la date de la story.', array( 'status' => 400 ) );
		}

		// Le compte : connecté à Storrito, et ses stickers proposés par Instagram (relu à Storrito au premier écran).
		$acc = self::account( (int) $tile->feed_id, 0 === $from );
		if ( null === $acc ) {
			$list = self::accounts();
			if ( is_wp_error( $list ) ) {
				return $list;
			}
			return new WP_Error( 'fc_st_gone', 'Le compte @' . $conf['user'] . ' n’est pas connecté à Storrito : connecte-le dans Storrito, ou choisis un autre compte dans les réglages de l’espace.', array( 'status' => 400 ) );
		}
		$no = self::refused( $slides, $acc );
		if ( $no ) {
			return new WP_Error( 'fc_st_unsupported', 'Instagram ne propose pas ' . ( count( $no ) > 1 ? 'les stickers ' : 'le sticker ' ) . FC_Metricool::and_list( $no ) . ' au compte @' . $acc['user'] . ' : retire-' . ( count( $no ) > 1 ? 'les' : 'le' ) . ' de la story, puis programme-la.', array( 'status' => 400 ) );
		}

		// Chaque écran : son fichier, sa durée, ses comptes à rebours. Au premier envoi, toute la story est vérifiée.
		$pages = array();
		foreach ( $slides as $i => $sl ) {
			if ( $i < ( 0 === $from ? 0 : $from ) || ( $i > $to && $from > 0 ) ) {
				continue;
			}
			$n = $total > 1 ? 'L’écran ' . ( $i + 1 ) : 'L’écran';
			if ( ! wp_get_attachment_url( (int) $sl->att_id ) ) {
				return new WP_Error( 'fc_st_file', $n . ' est introuvable sur le site : remplace-le puis réessaie.', array( 'status' => 400 ) );
			}
			if ( 'video' === $sl->type ) {
				$meta = wp_get_attachment_metadata( (int) $sl->att_id );
				$len  = is_array( $meta ) ? (float) ( $meta['length'] ?? 0 ) : 0;
				if ( $len > self::VIDEO_MAX ) {
					return new WP_Error( 'fc_st_long', $n . ' dure ' . (int) round( $len ) . ' secondes : une story vidéo dure 60 secondes au plus. Coupe-la en deux écrans.', array( 'status' => 400 ) );
				}
			}
			$stk = self::stickers_of( $sl );
			foreach ( $stk ? $stk['items'] : array() as $s ) {
				if ( 'countdown' === $s['t'] && self::end_ts( $s['end'] ) <= $at + 60 * $i ) {
					return new WP_Error( 'fc_st_countdown', $n . ' : le compte à rebours se termine avant la publication de la story. Change sa date de fin.', array( 'status' => 400 ) );
				}
			}
			if ( $i >= $from && $i <= $to ) {
				$pages[ $i ] = self::story_html( $sl, $stk );
			}
		}

		if ( 0 === $from ) {
			$fb = null === $fb ? $conf['fb'] : (bool) $fb;
			$fb = $fb && $acc['fb'];
			// Reprogrammation : l'ancienne version est d'abord retirée (de Storrito ou de Metricool).
			if ( FC_Metricool::sched_of( $tile ) ) {
				$gone = FC_Metricool::cancel( $tile );
				if ( is_wp_error( $gone ) ) {
					return $gone;
				}
			}
			$rec = array(
				'via'  => 'storrito',
				'ids'  => array(),
				'user' => $acc['user'],
				'date' => (string) $tile->pdate,
				'time' => $time,
				'fb'   => $fb,
				'by'   => FC_DB::person_name( wp_get_current_user() ),
				'at'   => time(),
				'warn' => '',
			);
		}

		if ( function_exists( 'set_time_limit' ) ) {
			@set_time_limit( 0 ); // phpcs:ignore WordPress.PHP.NoSilencedErrors -- jusqu'à 2 minutes par écran côté Storrito.
		}
		ignore_user_abort( true );
		$warns = array();
		$error = null;
		foreach ( $pages as $i => $html ) {
			$uuid = wp_generate_uuid4();
			$body = array(
				'instagramUsername' => $acc['user'],
				'storyPostUuid'     => $uuid,
				'html'              => $html,
				'date'              => gmdate( 'Y-m-d\\TH:i:s\\Z', $at + 60 * $i ),
			);
			if ( $fb && $acc['fb'] ) {
				$body['shareToFacebook']       = true;
				$body['facebookDestinationId'] = $acc['fb'][0]['id'];
			}
			$res = self::request( 'schedule-instagram-story', $body, 120, true );
			if ( is_wp_error( $res ) ) {
				$error = $res;
				break;
			}
			$rec['ids'][] = array(
				'uuid'   => (string) ( $res['storyPostUuid'] ?? $uuid ),
				'status' => 'scheduled',
			);
			foreach ( (array) ( $res['warnings'] ?? array() ) as $w ) {
				if ( is_string( $w ) && '' !== trim( $w ) ) {
					$warns[] = ( $total > 1 ? 'Écran ' . ( $i + 1 ) . ' : ' : '' ) . self::warn_text( $w );
				}
			}
		}

		$sent = count( $rec['ids'] );
		if ( ! $sent ) {
			FC_DB::update_tile( (int) $tile->id, array( 'sched' => null ) );
			return $error;
		}
		$done        = $sent >= $total;
		$rec['run']  = $done || $error ? '' : 'en cours';
		$rec['sig']  = self::fingerprint( $tile, $slides );
		$rec['warn'] = mb_substr( trim( $rec['warn'] . ' ' . implode( ' ', $warns ) ), 0, 1500 );
		if ( ! $done ) {
			$rec['sig']['media'] = 'partiel'; // tant que tous les écrans ne sont pas partis, la fiche propose de reprogrammer.
		}
		FC_DB::update_tile( (int) $tile->id, array( 'sched' => wp_json_encode( $rec ) ) );
		if ( 0 === $from && $acc['fb'] && $fb !== $conf['fb'] ) {
			self::patch_conf( (int) $tile->feed_id, array( 'fb' => $fb ) ); // le choix sert d'office aux prochaines stories.
		}
		if ( $error ) {
			return new WP_Error( 'fc_st_partial', $sent . ' écran' . ( $sent > 1 ? 's' : '' ) . ' sur ' . $total . ' programmé' . ( $sent > 1 ? 's' : '' ) . '. ' . $error->get_error_message(), array( 'status' => 502 ) );
		}
		return array(
			'sched' => $rec,
			'warns' => $warns,
			'warn'  => $warns ? mb_substr( 'Storrito signale : ' . implode( ' ', $warns ) . ' Vérifie l’aperçu de la story.', 0, 1500 ) : '',
			'next'  => $done ? null : $sent,
		);
	}

	/**
	 * Remarque de Storrito, en texte : ses balises de stickers (<insta-link>…) deviennent leur nom en français.
	 */
	public static function warn_text( $w ) {
		$w = preg_replace_callback(
			'/<\/?(insta-[a-z-]+)[^>]*>/i',
			static function ( $m ) {
				$el = strtolower( $m[1] );
				foreach ( self::TYPES as $t ) {
					if ( $t[1] === $el ) {
						return '« ' . $t[0] . ' »';
					}
				}
				return 'insta-story' === $el ? '« story »' : '« ' . $el . ' »';
			},
			(string) $w
		);
		return trim( preg_replace( '/\s+/', ' ', wp_strip_all_tags( $w ) ) );
	}

	/**
	 * Où en sont les écrans d'une story programmée (programmée, publiée, en échec, annulée), avec l'aperçu rendu par Storrito.
	 * La trace de programmation garde ce relevé.
	 */
	public static function check( $tile ) {
		$s = FC_Metricool::sched_of( $tile );
		if ( ! $s || 'storrito' !== ( $s['via'] ?? '' ) ) {
			return new WP_Error( 'fc_st_none', 'Cette story n’est pas programmée sur Storrito.', array( 'status' => 400 ) );
		}
		if ( ! self::connected() ) {
			return new WP_Error( 'fc_st_off', 'Storrito n’est plus connecté.', array( 'status' => 400 ) );
		}
		foreach ( $s['ids'] as $i => $p ) {
			$res = self::request( 'status-instagram-story', array( 'storyPostUuid' => (string) $p['uuid'] ) );
			if ( is_wp_error( $res ) ) {
				return $res;
			}
			$st = in_array( $res['status'] ?? '', array( 'scheduled', 'executed', 'failed', 'canceled' ), true ) ? $res['status'] : 'scheduled';
			$s['ids'][ $i ]['status'] = $st;
			$prev = isset( $res['previewUrl'] ) ? esc_url_raw( (string) $res['previewUrl'], array( 'https', 'http' ) ) : '';
			if ( '' !== $prev ) {
				$s['ids'][ $i ]['preview'] = $prev;
			}
			unset( $s['ids'][ $i ]['error'] );
			if ( 'failed' === $st ) {
				$s['ids'][ $i ]['error'] = mb_substr( sanitize_text_field( (string) ( $res['errorMessage'] ?? '' ) ), 0, 300 );
			}
		}
		$s['checked'] = time();
		FC_DB::update_tile( (int) $tile->id, array( 'sched' => wp_json_encode( $s ) ) );
		return true;
	}

	/**
	 * Retire une story de Storrito (les écrans pas encore publiés) et efface sa trace.
	 * true : fait ; WP_Error : Storrito a refusé.
	 */
	public static function cancel( $tile, $s ) {
		$future = self::ts( $s['date'], $s['time'] ) + 60 * count( (array) $s['ids'] ) > time();
		if ( $future && ! self::connected() ) {
			return new WP_Error( 'fc_st_off', 'Storrito n’est plus connecté : retire cette story de ton planning Storrito toi-même.', array( 'status' => 400 ) );
		}
		if ( $future ) {
			foreach ( (array) $s['ids'] as $p ) {
				$uuid = (string) ( $p['uuid'] ?? '' );
				if ( '' === $uuid || in_array( $p['status'] ?? '', array( 'executed', 'failed', 'canceled' ), true ) ) {
					continue;
				}
				$res = self::request( 'cancel-instagram-story', array( 'storyPostUuid' => $uuid ), 30, true );
				if ( is_wp_error( $res ) ) {
					// Déjà publiée, en échec ou inconnue : rien à retirer. Sinon, l'erreur remonte.
					$st = self::request( 'status-instagram-story', array( 'storyPostUuid' => $uuid ) );
					$ok = is_array( $st ) && in_array( $st['status'] ?? '', array( 'executed', 'failed', 'canceled' ), true );
					if ( ! $ok && 404 !== (int) ( $res->get_error_data()['http'] ?? 0 ) ) {
						return $res;
					}
				}
			}
		}
		FC_DB::update_tile( (int) $tile->id, array( 'sched' => null ) );
		return true;
	}
}
