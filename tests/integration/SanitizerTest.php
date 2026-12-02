<?php declare(strict_types = 1);

namespace RemoteDataBlocks\IntegrationTests;

use PHPUnit\Framework\TestCase;
use RemoteDataBlocks\Sanitization\Sanitizer;

/**
 * Covers the id sanitizer with WordPress's own tag functions, which the unit
 * tests only stub.
 */
class SanitizerTest extends TestCase {
	public static function provideIds(): array {
		return [
			'percent-encoded characters' => [ 'campaign%20April', 'campaign%20April' ],
			'double spaces' => [ 'a  b', 'a  b' ],
			'surrounding spaces' => [ '  padded  ', 'padded' ],
			'markup' => [ '<img src=x onerror=alert(1)>rec1', 'rec1' ],
			'script block' => [ 'rec<script>alert(1)</script>2', 'rec2' ],
			'stray less-than sign' => [ 'a<b', 'a&lt;b' ],
			'less-than sign before a newline' => [ "<\nimg src=x onerror=1>", '&lt; img src=x onerror=1>' ],
			'invalid UTF-8' => [ "a\xffb", '' ],
			'leading and trailing newlines' => [ "\nrec\n", 'rec' ],
			'nested tags' => [ '<<script>script>alert(1)</script>5', '&lt;5' ],
			'newlines and tabs' => [ "line1\nline2\tx\r\nend", 'line1 line2 x end' ],
		];
	}

	/** @dataProvider provideIds */
	public function testIdKeepsOpaqueValuesAndStripsMarkup( string $id, string $expected ): void {
		$this->assertSame( $expected, Sanitizer::sanitize_primitive_type( 'id', $id ) );
	}
}
