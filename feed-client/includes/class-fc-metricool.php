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

	/**
	 * Réseaux sur lesquels on programme depuis l'espace client, dans l'ordre d'affichage :
	 * nom, story possible, visuels au plus (0 : pas de limite), vidéo mêlée à d'autres visuels possible, caractères au plus (0 : pas de limite).
	 */
	const NETS = array(
		'instagram' => array( 'Instagram', true, 20, true, 2200 ),
		'facebook'  => array( 'Facebook', true, 0, true, 0 ),
		'tiktok'    => array( 'TikTok', false, 35, false, 2200 ),
		'linkedin'  => array( 'LinkedIn', false, 20, false, 3000 ),
		'threads'   => array( 'Threads', false, 20, true, 500 ),
		'bluesky'   => array( 'Bluesky', false, 4, false, 300 ),
		'twitter'   => array( 'X', false, 4, true, 0 ),
	);

	/** Réseaux qu'une marque peut avoir, mais qui demandent un réglage de plus dans Metricool (tableau Pinterest, titre YouTube…). */
	const ELSEWHERE = array(
		'pinterest' => 'Pinterest',
		'youtube'   => 'YouTube',
		'gmb'       => 'Google Business Profile',
	);

	/** Autres noms donnés aux réseaux dans les réponses de Metricool. */
	const ALIAS = array(
		'linkedincompany'   => 'linkedin',
		'x'                 => 'twitter',
		'googlemybusiness'  => 'gmb',
		'facebookpageid'    => 'facebook',
		'instagramusername' => 'instagram',
		'instagrambusiness' => 'instagram',
	);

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

	/**
	 * Marque Metricool et heure par défaut d'un espace.
	 * nets : réseaux connectés à la marque au dernier relevé (null : jamais relevé).
	 * pick : réseaux cochés par défaut, pour les posts et pour les stories (null : pas encore choisi).
	 */
	public static function conf( $feed_id ) {
		$m    = FC_DB::get_meta( (int) $feed_id, 'metricool', array() );
		$m    = is_array( $m ) ? $m : array();
		$time = self::clean_time( $m['time'] ?? '' );
		$pick = isset( $m['pick'] ) && is_array( $m['pick'] ) ? $m['pick'] : array();
		return array(
			'blog'  => absint( $m['blog'] ?? 0 ),
			'label' => (string) ( $m['label'] ?? '' ),
			'time'  => $time ? $time : self::TIME,
			'nets'  => isset( $m['nets'] ) && is_array( $m['nets'] ) ? self::known( $m['nets'] ) : null,
			'pick'  => array(
				'post'  => isset( $pick['post'] ) && is_array( $pick['post'] ) ? self::known( $pick['post'], false ) : null,
				'story' => isset( $pick['story'] ) && is_array( $pick['story'] ) ? self::known( $pick['story'], false ) : null,
			),
		);
	}

	/** $nets : réseaux de la marque s'ils sont connus. Même marque qu'avant : les réseaux cochés par défaut sont gardés. */
	public static function save_conf( $feed_id, $blog, $label, $time, $nets = null ) {
		$old  = self::conf( $feed_id );
		$same = absint( $blog ) === $old['blog'];
		FC_DB::set_meta(
			(int) $feed_id,
			'metricool',
			array(
				'blog'  => absint( $blog ),
				'label' => mb_substr( (string) $label, 0, 120 ),
				'time'  => self::clean_time( $time ) ? $time : self::TIME,
				'nets'  => null !== $nets ? self::known( $nets ) : ( $same ? $old['nets'] : null ),
				'pick'  => $same ? $old['pick'] : array(
					'post'  => null,
					'story' => null,
				),
			)
		);
	}

	private static function patch_conf( $feed_id, $patch ) {
		$m = FC_DB::get_meta( (int) $feed_id, 'metricool', array() );
		FC_DB::set_meta( (int) $feed_id, 'metricool', array_merge( is_array( $m ) ? $m : array(), $patch ) );
	}

	/** Réseaux cochés par défaut pour les posts ($kind « post ») ou les stories (« story ») de l'espace ; null les oublie. */
	public static function save_pick( $feed_id, $kind, $nets ) {
		$pick = self::conf( $feed_id )['pick'];
		$pick[ 'story' === $kind ? 'story' : 'post' ] = null === $nets ? null : self::known( $nets, false );
		self::patch_conf( $feed_id, array( 'pick' => $pick ) );
	}

	/** Ne garde que les réseaux connus, sans doublon, dans l'ordre d'affichage. $all : avec ceux qui se programment depuis Metricool. */
	private static function known( $list, $all = true ) {
		$keys = array_keys( self::NETS );
		if ( $all ) {
			$keys = array_merge( $keys, array_keys( self::ELSEWHERE ) );
		}
		return array_values( array_intersect( $keys, array_map( 'strval', array_filter( (array) $list, 'is_scalar' ) ) ) );
	}

	/** Noms des réseaux : « Instagram », « Facebook »… */
	public static function labels( $keys ) {
		$out = array();
		foreach ( (array) $keys as $k ) {
			if ( isset( self::NETS[ $k ] ) ) {
				$out[] = self::NETS[ $k ][0];
			} elseif ( isset( self::ELSEWHERE[ $k ] ) ) {
				$out[] = self::ELSEWHERE[ $k ];
			}
		}
		return $out;
	}

	/** « Instagram », « Instagram et Facebook », « Instagram, Facebook et TikTok ». */
	public static function and_list( $words ) {
		$words = array_values( (array) $words );
		$last  = array_pop( $words );
		return $words ? implode( ', ', $words ) . ' et ' . $last : (string) $last;
	}

	/**
	 * Réseaux connectés à la marque de l'espace. Sans $remote, Metricool n'est pas interrogé :
	 * la liste des marques gardée 10 minutes, sinon le dernier relevé enregistré avec l'espace (null : jamais relevé).
	 * Le relevé de l'espace est mis à jour au passage.
	 */
	public static function brand_nets( $feed_id, $remote = false, $timeout = 25 ) {
		$c = self::conf( $feed_id );
		if ( ! $c['blog'] ) {
			return null;
		}
		$list = $remote ? self::brands( false, $timeout ) : ( self::connected() ? get_transient( self::cache_key() ) : false );
		if ( is_array( $list ) ) {
			foreach ( $list as $b ) {
				if ( $b['id'] === $c['blog'] && isset( $b['nets'] ) ) {
					if ( $b['nets'] !== $c['nets'] ) {
						self::patch_conf( $feed_id, array( 'nets' => $b['nets'] ) );
					}
					return $b['nets'];
				}
			}
		}
		return $c['nets'];
	}

	/** Réseaux sur lesquels on peut programmer depuis l'espace client. Réseaux inconnus : Instagram, comme avant. */
	public static function usable( $nets ) {
		return null === $nets ? array( 'instagram' ) : self::known( $nets, false );
	}

	/** Réseaux cochés d'office : le dernier choix fait pour cet espace, sinon Instagram (ou le premier réseau de la marque). */
	public static function default_pick( $conf, $avail, $story ) {
		$ok = $story ? array_values( array_filter( $avail, array( __CLASS__, 'has_story' ) ) ) : $avail;
		$p  = $conf['pick'][ $story ? 'story' : 'post' ];
		if ( null === $p && $story ) {
			$p = $conf['pick']['post']; // les stories suivent d'abord le choix fait pour les posts.
		}
		$p = is_array( $p ) ? array_values( array_intersect( $ok, $p ) ) : array();
		if ( ! $p && $ok ) {
			$p = in_array( 'instagram', $ok, true ) ? array( 'instagram' ) : array( $ok[0] );
		}
		return $p;
	}

	public static function has_story( $k ) {
		return ! empty( self::NETS[ $k ][1] );
	}

	/** Ce qui empêche d'envoyer ces visuels et ce texte sur un réseau ('' : rien). */
	private static function misfit( $k, $media, $text ) {
		list( , , $max, $mix, $chars ) = self::NETS[ $k ];
		$n   = count( $media );
		$vid = count( array_filter( wp_list_pluck( $media, 'video' ) ) );
		if ( $max && $n > $max ) {
			return $max . ' visuels au plus';
		}
		if ( ! $mix && $vid && $n > 1 ) {
			return 'une vidéo seule, ou des images seulement';
		}
		$len = mb_strlen( (string) $text );
		if ( $chars && $len > $chars ) {
			return $chars . ' caractères au plus dans la légende (elle en fait ' . $len . ')';
		}
		return '';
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
		$c   = self::conf( $feed_id );
		$out = array(
			'on'      => true,
			'blog'    => $c['blog'],
			'brand'   => self::brand_name( $c ),
			'time'    => $c['time'],
			'planner' => $c['blog'] ? self::planner( $c['blog'] ) : null,
		);
		if ( ! $c['blog'] ) {
			return $out;
		}
		// Les réseaux de la marque : relevés sans appeler Metricool, sauf la toute première fois (réponse attendue 6 s au plus).
		$nets = self::brand_nets( $feed_id );
		if ( null === $nets && ! get_transient( 'fc_mc_brands_fail' ) ) {
			$nets = self::brand_nets( $feed_id, true, 6 );
			$c    = self::conf( $feed_id );
		}
		$avail       = self::usable( $nets );
		$out['nets'] = array_map(
			function ( $k ) {
				$n = self::NETS[ $k ];
				return array(
					'k'     => $k,
					'label' => $n[0],
					'story' => $n[1],
					'max'   => $n[2],
					'mix'   => $n[3],
					'chars' => $n[4],
				);
			},
			$avail
		);
		$out['other'] = self::labels( array_intersect( array_keys( self::ELSEWHERE ), (array) $nets ) );
		$out['pick']  = array(
			'post'  => self::default_pick( $c, $avail, false ),
			'story' => self::default_pick( $c, $avail, true ),
		);
		return $out;
	}

	/* ---------- échanges avec Metricool ---------- */

	private static function request( $method, $path, $query = array(), $body = null, $blog = 0, $timeout = 25 ) {
		$q = array( 'userId' => self::user_id() );
		if ( $blog ) {
			$q['blogId'] = (int) $blog;
		}
		$url  = self::base() . $path . '?' . http_build_query( array_merge( $q, $query ), '', '&', PHP_QUERY_RFC3986 );
		$args = array(
			'method'  => $method,
			'timeout' => $timeout,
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

	private static function cache_key() {
		return 'fc_mc_brands2_' . md5( self::user_id() . '|' . self::token() );
	}

	/**
	 * Réseaux connectés à une marque, d'après la réponse de Metricool : [ 'instagram' => 'compte', 'facebook' => '…' ].
	 * Réponse récente : « networksData » { instagramData, facebookData… } ; plus ancienne : instagram, facebook… à la racine.
	 */
	private static function nets_of( $b ) {
		$src   = isset( $b['networksData'] ) && is_array( $b['networksData'] ) ? $b['networksData'] : $b;
		$found = array();
		foreach ( $src as $k => $v ) {
			if ( ! is_string( $k ) || ! ( is_string( $v ) || is_int( $v ) ) || '' === trim( (string) $v ) ) {
				continue;
			}
			$k = strtolower( preg_replace( '/Data$/', '', $k ) );
			$k = self::ALIAS[ $k ] ?? $k;
			if ( ! isset( $found[ $k ] ) ) {
				$found[ $k ] = ltrim( trim( (string) $v ), '@' );
			}
		}
		$out = array();
		foreach ( self::known( array_keys( $found ) ) as $k ) {
			$out[ $k ] = $found[ $k ];
		}
		return $out;
	}

	/**
	 * Marques du compte Metricool : [ { id, label, ig, nets } ], gardées 10 minutes.
	 * nets : réseaux connectés à la marque (« instagram », « facebook »…).
	 */
	public static function brands( $fresh = false, $timeout = 25 ) {
		if ( ! self::connected() ) {
			return new WP_Error( 'fc_mc_off', 'Renseigne d’abord l’identifiant et le jeton Metricool.' );
		}
		$key = self::cache_key();
		if ( ! $fresh ) {
			$cached = get_transient( $key );
			if ( is_array( $cached ) ) {
				return $cached;
			}
		}
		$res = self::request( 'GET', '/v2/settings/brands', array(), null, 0, $timeout );
		if ( is_wp_error( $res ) && ! in_array( $res->get_error_code(), array( 'fc_mc_auth', 'fc_mc_network' ), true ) ) {
			$res = self::request( 'GET', '/admin/simpleProfiles', array(), null, 0, $timeout );
		}
		if ( is_wp_error( $res ) ) {
			set_transient( 'fc_mc_brands_fail', 1, 5 * MINUTE_IN_SECONDS ); // la page de l'agence n'attend pas Metricool à chaque fois.
			return $res;
		}
		delete_transient( 'fc_mc_brands_fail' );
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
			$nets  = self::nets_of( $b );
			$out[] = array(
				'id'    => $id,
				'label' => $label ? $label : 'Marque n° ' . $id,
				'ig'    => $nets['instagram'] ?? '',
				'nets'  => array_keys( $nets ),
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
		if ( 'storrito' === ( $s['via'] ?? '' ) ) {
			return FC_Storrito::sched_js( $tile, $slides, $s );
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
			'nets'    => isset( $s['nets'] ) && is_array( $s['nets'] ) ? self::known( $s['nets'], false ) : array( 'instagram' ),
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
	 * $nets : réseaux cochés (« instagram », « facebook »…) ; null : ceux cochés d'office pour l'espace.
	 * Un post déjà programmé est d'abord retiré de Metricool (reprogrammation).
	 * Renvoie la trace de programmation enregistrée, ou une erreur lisible.
	 */
	public static function schedule( $tile, $time, $draft, $nets = null ) {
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

		// Les réseaux : ceux cochés, s'ils sont connectés à la marque et acceptent ces visuels et ce texte.
		$text  = $story ? '' : (string) ( $tile->caption ?? '' );
		$known = self::brand_nets( (int) $tile->feed_id, true );
		$avail = self::usable( $known );
		if ( ! $avail ) {
			return new WP_Error( 'fc_mc_nonet', 'Aucun réseau à programmer sur la marque Metricool de cet espace : connecte-lui Instagram ou Facebook dans Metricool.', array( 'status' => 400 ) );
		}
		$want = null === $nets ? self::default_pick( $conf, $avail, $story ) : self::known( $nets, false );
		if ( ! $want ) {
			return new WP_Error( 'fc_mc_nopick', 'Coche au moins un réseau.', array( 'status' => 400 ) );
		}
		$use  = array();
		$skip = array();
		foreach ( $want as $k ) {
			$label = self::NETS[ $k ][0];
			if ( null !== $known && ! in_array( $k, $avail, true ) ) {
				$skip[] = 'Pas programmé sur ' . $label . ' (ce réseau n’est pas connecté à la marque dans Metricool).';
			} elseif ( $story ) {
				if ( self::has_story( $k ) ) {
					$use[] = $k; // une story part écran par écran : rien d'autre à vérifier.
				}
			} else {
				$why = self::misfit( $k, $media, mb_substr( $text, 0, self::MAX_TEXT ) );
				if ( $why ) {
					$skip[] = 'Pas programmé sur ' . $label . ' (' . $why . ').';
				} else {
					$use[] = $k;
				}
			}
		}
		if ( ! $use ) {
			$msg = $skip ? implode( ' ', $skip ) : 'Les stories ne se programment que sur Instagram et Facebook.';
			return new WP_Error( 'fc_mc_nonet', $msg, array( 'status' => 400 ) );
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
				$posts[] = self::payload( self::local( $at + 60 * $i ), array( $m ), 'STORY', '', $draft, $use );
			}
		} else {
			$type    = 1 === count( $media ) && $media[0]['video'] ? 'REEL' : 'POST';
			$posts[] = self::payload( self::local( $at ), $media, $type, $text, $draft, $use );
		}

		if ( function_exists( 'set_time_limit' ) ) {
			@set_time_limit( 300 ); // phpcs:ignore WordPress.PHP.NoSilencedErrors
		}
		$ids   = array();
		$warn  = implode( ' ', $skip );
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
				$warn = trim( 'Metricool a enregistré le post sans ses visuels : vérifie-le dans ton planning Metricool. ' . implode( ' ', $skip ) );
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
			'nets'  => $use,
			'by'    => FC_DB::person_name( wp_get_current_user() ),
			'at'    => time(),
			'sig'   => self::fingerprint( $tile, $slides ),
		);
		if ( $error ) {
			$rec['sig']['media'] = 'partiel'; // la fiche signalera la story comme à reprogrammer.
		}
		FC_DB::update_tile( (int) $tile->id, array( 'sched' => wp_json_encode( $rec ) ) );
		if ( null !== $nets ) {
			// Le choix sert d'office aux prochains posts (ou stories) de l'espace.
			$keep = array_values( array_intersect( $want, null === $known ? $want : $avail ) );
			if ( $story ) {
				$keep = array_values( array_filter( $keep, array( __CLASS__, 'has_story' ) ) );
			}
			if ( $keep ) {
				self::save_pick( (int) $tile->feed_id, $story ? 'story' : 'post', $keep );
			}
		}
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

	/** Un envoi à Metricool : un seul post pour tous les réseaux cochés, chacun avec ses réglages. */
	private static function payload( $when, $media, $type, $text, $draft, $nets ) {
		$body = array(
			'publicationDate' => array(
				'dateTime' => $when,
				'timezone' => self::tz(),
			),
			'text'            => mb_substr( (string) $text, 0, self::MAX_TEXT ),
			'providers'       => array_map(
				function ( $k ) {
					return array( 'network' => $k );
				},
				$nets
			),
			'autoPublish'     => true,
			'draft'           => (bool) $draft,
			'media'           => $media,
		);
		foreach ( $nets as $k ) {
			$body[ $k . 'Data' ] = self::net_data( $k, $type );
		}
		return $body;
	}

	/** Réglages propres à chaque réseau. $type : POST, REEL (une vidéo seule) ou STORY. */
	private static function net_data( $k, $type ) {
		switch ( $k ) {
			case 'instagram':
				return 'REEL' === $type ? array(
					'type'           => 'REEL',
					'showReelOnFeed' => true,
				) : array( 'type' => $type );
			case 'facebook':
				// Une vidéo seule part en publication vidéo classique : Facebook l'accepte quel que soit son format.
				return array( 'type' => 'STORY' === $type ? 'STORY' : 'POST' );
			case 'linkedin':
				return array( 'type' => 'post' );
			case 'twitter':
				return array( 'tags' => array() );
			default:
				return new stdClass(); // les réglages par défaut du réseau dans Metricool.
		}
	}

	/**
	 * Retire un post de Metricool (s'il n'est pas encore publié) et efface sa trace. Une story programmée sur Storrito en est retirée.
	 * true : fait ; null : rien n'était programmé ; WP_Error : Metricool a refusé.
	 */
	public static function cancel( $tile ) {
		$s = self::sched_of( $tile );
		if ( ! $s ) {
			return null;
		}
		if ( 'storrito' === ( $s['via'] ?? '' ) ) {
			return FC_Storrito::cancel( $tile, $s ); // story programmée avec ses stickers sur Storrito.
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
