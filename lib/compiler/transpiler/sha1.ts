// SHA-1 of a string's UTF-8 bytes, as a lowercase hex string. QuickJS has no hashing built in; this
// names objects exactly as the legacy recipe did with "echo <path> | shasum".

function utf8(text: string): Uint8Array {
	const bytes: number[] = [];

	for(const char of text) {
		let code = char.codePointAt(0)!;

		if(code < 0x80) {
			bytes.push(code);
		}
		else if(code < 0x800) {
			bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
		}
		else if(code < 0x10000) {
			bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
		}
		else {
			bytes.push(0xf0 | (code >> 18), 0x80 | ((code >> 12) & 0x3f), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
		}
	}

	return new Uint8Array(bytes);
}

export function sha1(text: string): string {
	const message = utf8(text);
	const length = message.length;
	const blocks = ((length + 8) >> 6) + 1;
	const words = new Uint32Array(blocks * 16);

	for(let i = 0; i < length; i++) {
		words[i >> 2] |= message[i] << (24 - (i % 4) * 8);
	}

	words[length >> 2] |= 0x80 << (24 - (length % 4) * 8);
	words[blocks * 16 - 1] = length * 8;

	let h0 = 0x67452301, h1 = 0xefcdab89, h2 = 0x98badcfe, h3 = 0x10325476, h4 = 0xc3d2e1f0;
	const w = new Uint32Array(80);

	for(let block = 0; block < blocks; block++) {
		for(let t = 0; t < 16; t++) {
			w[t] = words[block * 16 + t];
		}

		for(let t = 16; t < 80; t++) {
			const x = w[t - 3] ^ w[t - 8] ^ w[t - 14] ^ w[t - 16];
			w[t] = (x << 1) | (x >>> 31);
		}

		let a = h0, b = h1, c = h2, d = h3, e = h4;

		for(let t = 0; t < 80; t++) {
			const f = t < 20 ? (b & c) | (~b & d) : t < 40 ? b ^ c ^ d : t < 60 ? (b & c) | (b & d) | (c & d) : b ^ c ^ d;
			const k = t < 20 ? 0x5a827999 : t < 40 ? 0x6ed9eba1 : t < 60 ? 0x8f1bbcdc : 0xca62c1d6;
			const temp = (((a << 5) | (a >>> 27)) + f + e + k + w[t]) >>> 0;
			e = d;
			d = c;
			c = (b << 30) | (b >>> 2);
			b = a;
			a = temp;
		}

		h0 = (h0 + a) >>> 0;
		h1 = (h1 + b) >>> 0;
		h2 = (h2 + c) >>> 0;
		h3 = (h3 + d) >>> 0;
		h4 = (h4 + e) >>> 0;
	}

	return [h0, h1, h2, h3, h4].map((h) => (h >>> 0).toString(16).padStart(8, "0")).join("");
}
