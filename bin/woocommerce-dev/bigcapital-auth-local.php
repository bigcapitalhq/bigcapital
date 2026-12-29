<?php
/**
 * Plugin Name: Bigcapital local WooCommerce approval and webhooks
 * Description: Support the private Docker relay and plain permalinks on this development store only.
 */
defined( 'ABSPATH' ) || exit;
if ( ! file_exists( '/.dockerenv' ) ) {
    return;
}

/** Preserve WooCommerce's own nonce-bearing approval links with plain permalinks. */
add_filter( 'woocommerce_get_endpoint_url', static function ( $url, $endpoint, $value, $permalink ) {
    if ( 'wc-auth/v1' !== $endpoint || get_option( 'permalink_structure' ) ||
        ! in_array( $value, array( 'login', 'authorize', 'access_granted' ), true ) ) {
        return $url;
    }
    return add_query_arg( array( 'wc-auth-version' => '1', 'wc-auth-route' => $value ), home_url( '/index.php' ) );
}, 10, 4 );

/** Limit the private trust exception to Bigcapital approval and opaque webhook routes. */
function bigcapital_is_local_delivery( $url ) {
    return preg_match( '~\Ahttps://bc-woo-callback\.test/api/sales-channels/woocommerce/(?:authorize/callback|webhooks/[A-Za-z0-9_-]{38,256})\z~', $url );
}

/** Allow WordPress safe requests to reach only the matching Docker relay endpoints. */
add_filter( 'http_request_host_is_external', static function ( $external, $host, $url ) {
    return $external || ( 'bc-woo-callback.test' === $host && bigcapital_is_local_delivery( $url ) );
}, 10, 3 );

/** Trust the pinned local certificate for these requests and refuse redirects. */
add_filter( 'http_request_args', static function ( $args, $url ) {
    if ( bigcapital_is_local_delivery( $url ) ) {
        $args['sslcertificates'] = __DIR__ . '/bigcapital-auth-local/ca.pem';
        $args['sslverify'] = true;
        $args['redirection'] = 0;
        $args['reject_unsafe_urls'] = true;
    }
    return $args;
}, 10, 2 );
