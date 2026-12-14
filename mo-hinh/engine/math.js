/* TSA Casio Engine · independent scientific expression evaluator */
(function (global) {
  "use strict";

  const LIMIT = Object.freeze({
    source: 2048, tokens: 768, depth: 80, work: 140000, terms: 16,
    bigint: 10n ** 180n, radical: 100000000n, sum: 12000, magnitude: 1e100
  });
  const ZERO = Object.freeze({ x: 0, terms: [] });

  function error(kind, detail) {
    const issue = new Error(detail ? kind + " — " + detail : kind);
    issue.code = kind;
    throw issue;
  }

  function domain(detail) {
    error("Math ERROR", detail);
  }

  function syntax(detail) {
    error("Syntax ERROR", detail);
  }

  function gcd(a, b) {
    while (b !== 0n) {
      const next = a % b;
      a = b;
      b = next;
    }
    return a < 0n ? -a : a;
  }

  function term(n, d = 1n, rad = 1n, pi = 0) {
    if (d === 0n) domain("Division by zero");
    const divisor = gcd(n, d) * (d < 0n ? -1n : 1n);
    n /= divisor;
    d /= divisor;
    if (n <= -LIMIT.bigint || n >= LIMIT.bigint || d >= LIMIT.bigint ||
        rad > LIMIT.radical || Math.abs(pi) > 12) return null;
    return { n, d, rad, pi };
  }

  function numberOf(item) {
    return Number(item.n) / Number(item.d) * Math.sqrt(Number(item.rad)) * Math.PI ** item.pi;
  }

  function scalar(x, terms = null) {
    return { x: x === 0 ? 0 : x, terms };
  }

  function fromTerms(terms, otherwise) {
    if (!terms || terms.includes(null)) return scalar(otherwise);
    return scalar(terms.reduce((sum, item) => sum + numberOf(item), 0), terms);
  }

  function rational(n, d = 1n) {
    if (n === 0n && d !== 0n) return ZERO;
    return fromTerms([term(n, d)], Number(n) / Number(d));
  }

  const ONE = rational(1n);
  const PI = fromTerms([term(1n, 1n, 1n, 1)], Math.PI);

  function exactDecimal(raw) {
    const parts = /^(\d*)(?:\.(\d*))?(?:e([+-]?\d+))?$/i.exec(raw);
    const number = Number(raw);
    if (!parts || !Number.isFinite(number)) domain("Number outside calculation range");
    const digits = parts[1] + (parts[2] || "");
    const exponent = Number(parts[3] || 0) - (parts[2] || "").length;
    if (digits.length > 180 || Math.abs(exponent) > 179) return scalar(number);
    const n = BigInt(digits || "0");
    return exponent < 0 ? rational(n, 10n ** BigInt(-exponent)) : rational(n * 10n ** BigInt(exponent));
  }

  function recurringDecimal(raw) {
    const plain = raw.replace(/̅/g, "");
    const bracketed = /^(\d*)\.(\d*)\[(\d+)\]$/.exec(raw);
    const overlined = /^(\d*)\.(\d*)((?:\d̅)+)$/.exec(raw);
    const match = bracketed || overlined;
    if (!match) return exactDecimal(plain);
    const [wholePart, prefix, repeating] = match.slice(1).map(part => part.replace(/̅/g, ""));
    if (wholePart.length + prefix.length + repeating.length > 150) {
      error("Stack ERROR", "Repeating decimal exceeds the supported length");
    }
    const cycle = 10n ** BigInt(repeating.length) - 1n;
    const place = 10n ** BigInt(prefix.length);
    const before = BigInt(wholePart + prefix || "0");
    return rational(before * cycle + BigInt(repeating), place * cycle);
  }

  function combineTerms(terms) {
    const byKey = new Map();
    for (const item of terms) {
      if (!item) return null;
      const key = item.rad + ":" + item.pi;
      const old = byKey.get(key);
      const merged = old
        ? term(old.n * item.d + item.n * old.d, old.d * item.d, old.rad, old.pi)
        : item;
      if (!merged) return null;
      if (merged.n === 0n) byKey.delete(key);
      else byKey.set(key, merged);
    }
    if (byKey.size > LIMIT.terms) return null;
    return [...byKey.values()].sort((a, b) => a.pi - b.pi || Number(a.rad - b.rad));
  }

  function negate(a) {
    return scalar(-a.x, a.terms && a.terms.map(item => ({ ...item, n: -item.n })));
  }

  function add(a, b) {
    return fromTerms(a.terms && b.terms && combineTerms([...a.terms, ...b.terms]), a.x + b.x);
  }

  function multiplyTerm(a, b) {
    const shared = gcd(a.rad, b.rad);
    return term(a.n * b.n * shared, a.d * b.d, a.rad / shared * (b.rad / shared), a.pi + b.pi);
  }

  function multiply(a, b) {
    if (!a.terms || !b.terms) return scalar(a.x * b.x);
    const products = [];
    for (const left of a.terms) {
      for (const right of b.terms) products.push(multiplyTerm(left, right));
    }
    return fromTerms(combineTerms(products), a.x * b.x);
  }

  function divide(a, b) {
    if (b.x === 0) domain("Division by zero");
    if (b.terms && b.terms.length === 1 && a.terms) {
      const item = b.terms[0];
      const inverse = term(item.d, item.n * item.rad, item.rad, -item.pi);
      if (inverse) return multiply(a, fromTerms([inverse], 1 / b.x));
    }
    if (b.terms && b.terms.length === 2 && a.terms) {
      const [left, right] = b.terms;
      if (left.pi === right.pi) {
        const conjugate = fromTerms([left, { ...right, n: -right.n }], null);
        const product = multiply(b, conjugate);
        if (product.terms?.length === 1) return divide(multiply(a, conjugate), product);
      }
    }
    return scalar(a.x / b.x);
  }

  function fraction(a) {
    if (a.terms?.length === 0) return { n: 0n, d: 1n };
    const item = a.terms?.length === 1 && a.terms[0];
    return item && item.rad === 1n && item.pi === 0 ? item : null;
  }

  function squareFree(n) {
    // Radical factoring only receives bounded safe integers.
    let rad = Number(n);
    let outside = 1;
    for (let d = 2; d * d <= rad; d += d === 2 ? 1 : 2) {
      while (rad % (d * d) === 0) {
        rad /= d * d;
        outside *= d;
      }
    }
    return { outside: BigInt(outside), rad: BigInt(rad) };
  }

  function integerRoot(n, k) {
    if (n < 2n || k === 1n) return n;
    const bits = Number(k) > n.toString(2).length ? 1 : Math.ceil(n.toString(2).length / Number(k));
    let lo = 1n;
    let hi = 1n << BigInt(bits);
    while (hi - lo > 1n) {
      const mid = (lo + hi) / 2n;
      if (mid ** k <= n) lo = mid;
      else hi = mid;
    }
    if (hi ** k === n) return hi;
    return lo ** k === n ? lo : null;
  }

  function realRoot(a, index) {
    const root = Math.sign(a.x) * Math.abs(a.x) ** (1 / index);
    const q = fraction(a);
    if (!q || !Number.isSafeInteger(index) || index < 1 || index > 128) return scalar(root);
    const k = BigInt(index);
    const n = q.n < 0n ? -q.n : q.n;
    const top = integerRoot(n, k);
    const bottom = integerRoot(q.d, k);
    if (top !== null && bottom !== null) return rational(q.n < 0n ? -top : top, bottom);
    if (index === 2 && n * q.d <= LIMIT.radical && n > 0n) {
      const { outside, rad } = squareFree(n * q.d);
      return fromTerms([term(outside, q.d, rad)], root);
    }
    return scalar(root);
  }

  function complex(re, im = ZERO, metadata = null) {
    return { re, im, metadata };
  }

  function real(a) {
    if (a.im.x !== 0) domain("This function requires real arguments");
    return a.re;
  }

  function numeric(x, y = 0) {
    return complex(scalar(x), y === 0 ? ZERO : scalar(y));
  }

  function whole(a, label = "an integer") {
    if (!Number.isSafeInteger(a.x)) domain("Expected " + label);
    return a.x;
  }

  function cadd(a, b) {
    return complex(add(a.re, b.re), add(a.im, b.im));
  }

  function cneg(a) {
    return complex(negate(a.re), negate(a.im));
  }

  function cmul(a, b) {
    if (a.im.x === 0 && b.im.x === 0) return complex(multiply(a.re, b.re));
    return complex(
      add(multiply(a.re, b.re), negate(multiply(a.im, b.im))),
      add(multiply(a.re, b.im), multiply(a.im, b.re))
    );
  }

  function cdiv(a, b) {
    if (b.im.x === 0) return complex(divide(a.re, b.re), divide(a.im, b.re));
    const bottom = add(multiply(b.re, b.re), multiply(b.im, b.im));
    const top = cmul(a, complex(b.re, negate(b.im)));
    return complex(divide(top.re, bottom), divide(top.im, bottom));
  }

  function intPower(a, power) {
    let answer = complex(ONE);
    let factor = a;
    const invert = power < 0;
    power = Math.abs(power);
    while (power > 0) {
      if (power % 2 === 1) answer = cmul(answer, factor);
      power = Math.floor(power / 2);
      if (power > 0) factor = cmul(factor, factor);
    }
    return invert ? cdiv(complex(ONE), answer) : answer;
  }

  function cpow(a, b, config) {
    const x = a.re.x;
    const y = a.im.x;
    const u = b.re.x;
    const v = b.im.x;
    if (x === 0 && y === 0 && (u <= 0 || v !== 0)) domain("Undefined power of zero");
    if (v === 0 && Number.isSafeInteger(u) && Math.abs(u) <= 256) return intPower(a, u);
    const exponent = v === 0 && fraction(b.re);
    if (y === 0 && v === 0) {
      if (exponent && exponent.d > 1n && exponent.d <= 128n &&
          (x >= 0 || exponent.d % 2n === 1n) &&
          exponent.n >= -256n && exponent.n <= 256n) {
        return intPower(complex(realRoot(a.re, Number(exponent.d))), Number(exponent.n));
      }
      if (x >= 0 || Number.isInteger(u)) return numeric(x ** u);
      if (exponent && exponent.d % 2n === 1n) {
        const magnitude = (-x) ** u;
        return numeric(exponent.n % 2n === 0n ? magnitude : -magnitude);
      }
    }
    if (!config.complex) domain("Result requires complex mode");
    if (v === 0 && exponent && exponent.d === 2n && exponent.n >= -255n && exponent.n <= 255n) {
      if (y === 0 && x < 0) {
        return intPower(complex(ZERO, realRoot(negate(a.re), 2)), Number(exponent.n));
      }
      const magnitude = absolute(a);
      const half = rational(2n);
      const major = realRoot(divide(add(magnitude, x < 0 ? negate(a.re) : a.re), half), 2);
      const minor = divide(y < 0 ? negate(a.im) : a.im, multiply(half, major));
      return intPower(x < 0
        ? complex(minor, y < 0 ? negate(major) : major)
        : complex(major, y < 0 ? negate(minor) : minor), Number(exponent.n));
    }
    const arg = Math.atan2(y, x);
    const logarithm = Math.log(Math.hypot(x, y));
    const radius = Math.exp(u * logarithm - v * arg);
    const theta = v * logarithm + u * arg;
    return numeric(radius * Math.cos(theta), radius * Math.sin(theta));
  }

  const names = Object.freeze({
    arcsin: "asin", arccos: "acos", arctan: "atan",
    arcsinh: "asinh", arccosh: "acosh", arctanh: "atanh",
    sigma: "sum", product: "prod", derivative: "diff", integrate: "integral",
    ran: "random", "ran#": "random", "ranint#": "randint", rand: "random",
    real: "re", imag: "im", conjugate: "conj", phase: "arg", perm: "npr", comb: "ncr",
    trunc: "int", floor: "intg", dms: "dms"
  });

  const functions = new Set(("sum prod diff integral sqrt cbrt root frac mixed log ln exp " +
    "sin cos tan asin acos atan sinh cosh tanh asinh acosh atanh abs arg re im conj polar pol rec " +
    "deg rad gra dms ncr npr gcd lcm rem remainder mod divr int intg ceil factor rnd round random randint").split(" "));

  const binary = Object.freeze({
    "=": 5, ":": 8, "+": 20, "-": 20, "*": 30, "/": 30, "÷R": 30,
    "·": 35, "ncr": 40, "npr": 40, "∠": 40, implicit: 50, "^": 70
  });

  const postfix = new Set(["!", "%", "²", "³", "⁻¹", "°", "ʳ", "ᵍ"]);

  function tokenize(source) {
    if (typeof source !== "string") syntax("Expected a calculation expression");
    if (source.length > LIMIT.source) error("Stack ERROR", "Expression too long");
    source = source.replace(/[−–]/g, "-").replace(/×\s*10\s*\^\s*(?=[+-]?\d)/g, "E")
      .replace(/÷\s*[rR](?=\s*[+\-.(\d])/g, "÷R")
      .replace(/\*\*/g, "^").replace(/×/g, "*").replace(/÷(?!R)/g, "/")
      .replace(/[ｘＸ]/g, "x").replace(/，/g, ",").replace(/＝/g, "=")
      .replace(/′|’/g, "'").replace(/″|”|''/g, '"')
      .replace(/ᴇ(?=[+-]?\d)/g, "E").replace(/\{/g, "(").replace(/\}/g, ")");
    let position = 0;
    const tokens = [];
    while (position < source.length) {
      const tail = source.slice(position);
      const character = tail[0];
      if (/\s/.test(character)) {
        position++;
        continue;
      }
      let pop;
      let type = "operator";
      if ((pop = /^(?:\d*\.\d*(?:\[\d+\]|(?:\d̅)+)|(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)/.exec(tail))) {
        type = "number";
      } else if ((pop = /^(?:ncr|npr)(?![A-Za-z_])/i.exec(tail))) {
        type = "name";
      } else if ((pop = /^(?:RanInt#|Ran#|[A-Za-z_][A-Za-z_0-9]*|π|∞|Σ|∑|Π|∏|∫)/i.exec(tail))) {
        type = "name";
      } else {
        pop = /^(?:÷R|⁻¹|[()+\-*/^,%!∠°ʳᵍ²³√∛:'"=·])/.exec(tail);
      }
      if (!pop) syntax("Unexpected character " + character + " at " + (position + 1));
      const key = pop[0].toLowerCase();
      const factors = type === "name" && !functions.has(key) && !Object.hasOwn(names, key) && compactFactors(pop[0]);
      if (factors && factors.length > 1) {
        let offset = position;
        for (const name of factors) {
          tokens.push({ type, text: name, position: offset });
          offset += name.length;
        }
      } else {
        tokens.push({ type, text: pop[0], position });
      }
      position += pop[0].length;
      if (tokens.length > LIMIT.tokens) error("Stack ERROR", "Too many input tokens");
    }
    tokens.push({ type: "end", text: "", position });
    return tokens;
  }

  function parse(source) {
    const tokens = tokenize(source);
    let current = 0;
    const peek = (offset = 0) => tokens[current + offset] || tokens[tokens.length - 1];
    const read = () => tokens[current++];
    function expect(text) {
      const item = read();
      if (item.text !== text) syntax("Expected " + text + " at " + (item.position + 1));
    }

    function begin(level, depth) {
      if (depth > LIMIT.depth) error("Stack ERROR", "Too many nested operations");
      const first = read();
      const text = first.text;
      let tree;
      if (first.type === "number") {
        tree = { type: "literal", value: complex(recurringDecimal(text)) };
      } else if (first.type === "name") {
        const key = text.toLowerCase();
        const variable = text === "π" || compactFactors(text);
        if (peek().text === "(" && (!variable || functions.has(key) || Object.hasOwn(names, key))) {
          read();
          const args = [];
          if (peek().text !== ")") {
            do {
              args.push(begin(9, depth + 1));
              if (peek().text !== ",") break;
              read();
            } while (true);
          }
          expect(")");
          tree = { type: "call", name: text, args };
        } else {
          tree = { type: "variable", name: text };
        }
      } else if (text === "(") {
        tree = begin(9, depth + 1);
        expect(")");
      } else if (text === "+" || text === "-") {
        tree = { type: "unary", text, arg: begin(60, depth + 1) };
      } else if (text === "√" || text === "∛") {
        tree = { type: "call", name: text === "√" ? "sqrt" : "cbrt", args: [begin(71, depth + 1)] };
      } else {
        syntax("Expected a value at " + (first.position + 1));
      }

      while (peek().type !== "end") {
        const next = peek();
        const nextText = next.text.toLowerCase();
        if (postfix.has(nextText)) {
          if (74 < level) break;
          read();
          if (nextText === "°" && peek().type === "number" && ["'", '"', "°"].includes(peek(1).text)) {
            const args = [tree];
            if (peek(1).text === "'" || peek(1).text === "°") {
              args.push({ type: "literal", value: complex(exactDecimal(read().text)) });
              read();
            }
            if (peek().type === "number" && ['"', "°"].includes(peek(1).text)) {
              if (args.length === 1) args.push({ type: "literal", value: complex(ZERO) });
              args.push({ type: "literal", value: complex(exactDecimal(read().text)) });
              read();
            }
            tree = { type: "call", name: "dms", args };
          } else {
            tree = { type: "postfix", text: nextText, arg: tree };
          }
          continue;
        }
        const implicit = !Object.hasOwn(binary, nextText) &&
          (next.type === "name" || ["(", "√", "∛"].includes(next.text) ||
            (next.type === "number" && tokens[current - 1].text === ")"));
        const op = implicit ? "implicit" : nextText === "÷r" ? "÷R" : nextText;
        const strength = Object.hasOwn(binary, op) ? binary[op] : 0;
        if (strength < level) break;
        if (!implicit) read();
        const right = begin(strength + (op === "^" ? 0 : 1), depth + 1);
        tree = { type: "binary", text: op, left: tree, right };
      }
      return tree;
    }

    const tree = begin(1, 0);
    if (peek().type !== "end") syntax("Unexpected " + peek().text + " at " + (peek().position + 1));
    return tree;
  }


  const angleUnits = Object.freeze({ DEG: rational(180n), RAD: PI, GRA: rational(200n) });

  function exactTrig(key, eighth, twelfth) {
    const list = eighth
      ? [ZERO, fromTerms([term(1n, 2n, 2n)], Math.SQRT1_2), ONE,
        fromTerms([term(1n, 2n, 2n)], Math.SQRT1_2)]
      : [ZERO, rational(1n, 2n), fromTerms([term(1n, 2n, 3n)], Math.sqrt(3) / 2),
        ONE, fromTerms([term(1n, 2n, 3n)], Math.sqrt(3) / 2), rational(1n, 2n)];
    const count = list.length;
    const step = eighth || twelfth;
    function sin(index) {
      index = ((index % (2 * count)) + 2 * count) % (2 * count);
      return index < count ? list[index] : negate(list[index - count]);
    }
    if (key === "sin") return sin(step);
    const cosine = sin(step + count / 2);
    return key === "cos" ? cosine : divide(sin(step), cosine);
  }

  function trig(key, a, config) {
    const bound = config.angle === "DEG" ? 9e9 : config.angle === "RAD" ? 157079632.7 : 1e10;
    if (Math.abs(a.x) >= bound) domain("Angle outside calculation range");
    const halfTurn = divide(a, angleUnits[config.angle]);
    const exact = fraction(halfTurn);
    if (exact) {
      const rem = exact.n % (2n * exact.d);
      if (rem === 0n || (rem * 6n) % exact.d === 0n) {
        return exactTrig(key, 0, Number(rem * 6n / exact.d));
      }
      if ((rem * 4n) % exact.d === 0n) {
        return exactTrig(key, Number(rem * 4n / exact.d), 0);
      }
      if ((rem * 12n) % exact.d === 0n) {
        const angle = Number(rem * 12n / exact.d);
        const cosine = exactTrig("cos", 0, Math.round(angle / 2));
        const sine = exactTrig("sin", 0, Math.round(angle / 2));
        const turn = angle - 2 * Math.round(angle / 2);
        const c = fromTerms([term(1n, 4n, 6n), term(1n, 4n, 2n)], 0);
        const s = fromTerms([term(BigInt(turn), 4n, 6n), term(BigInt(-turn), 4n, 2n)], 0);
        const co = add(multiply(cosine, c), negate(multiply(sine, s)));
        const si = add(multiply(sine, c), multiply(cosine, s));
        return key === "cos" ? co : key === "sin" ? si : divide(si, co);
      }
    }
    const radians = (halfTurn.x % 2) * Math.PI;
    const result = Math[key](radians);
    if (key === "tan" && Math.abs(Math.cos(radians)) < 2e-15) domain("Tangent undefined at this angle");
    return scalar(result);
  }

  function invTrig(key, a, config) {
    if (key !== "atan" && Math.abs(a.x) > 1) domain("Outside the inverse trigonometric domain");
    const cosine = key === "acos";
    if (a.terms) {
      const reference = key === "atan"
        ? [[ZERO, 0, 1], [fromTerms([term(1n, 3n, 3n)], 0), 1, 6],
          [ONE, 1, 4], [fromTerms([term(1n, 1n, 3n)], 0), 1, 3]]
        : [[ZERO, 0, 1], [rational(1n, 2n), 1, 6], [fromTerms([term(1n, 2n, 2n)], 0), 1, 4],
          [fromTerms([term(1n, 2n, 3n)], 0), 1, 3], [ONE, 1, 2]];
      for (const [target, n, d] of reference) {
        if (add(a.x < 0 ? negate(a) : a, negate(target)).terms?.length !== 0) continue;
        const sign = a.x < 0 ? -1 : 1;
        const factor = rational(BigInt(sign * n), BigInt(d));
        return multiply(cosine ? add(rational(1n, 2n), negate(factor)) : factor, angleUnits[config.angle]);
      }
    }
    return scalar(Math[key](a.x) * angleUnits[config.angle].x / Math.PI);
  }

  function convertAngle(a, from, config) {
    return multiply(divide(a, angleUnits[from]), angleUnits[config.angle]);
  }

  function absolute(a) {
    if (a.im.x === 0) return a.re.x < 0 ? negate(a.re) : a.re;
    const square = add(multiply(a.re, a.re), multiply(a.im, a.im));
    return square.terms && square.x !== 0 ? realRoot(square, 2) : scalar(Math.hypot(a.re.x, a.im.x));
  }

  function argument(a, config) {
    if (a.re.x === 0 && a.im.x === 0) domain("Argument undefined at zero");
    if (a.im.x === 0) return a.re.x < 0 ? angleUnits[config.angle] : ZERO;
    const half = divide(angleUnits[config.angle], rational(2n));
    if (a.re.x === 0) return a.im.x < 0 ? negate(half) : half;
    const acute = invTrig("atan", divide(a.im, a.re), config);
    if (a.re.x > 0) return acute;
    return add(acute, a.im.x < 0 ? negate(angleUnits[config.angle]) : angleUnits[config.angle]);
  }

  function rectangular(radius, angle, config) {
    return complex(multiply(radius, trig("cos", angle, config)), multiply(radius, trig("sin", angle, config)));
  }

  function arrangement(n, k, combination) {
    n = whole(n, "a nonnegative integer");
    k = whole(k, "a nonnegative integer");
    if (n < 0 || n >= 1e10 || k < 0 || k > n) domain("Expected 0 ≤ r ≤ n < 10^10");
    if (combination) k = Math.min(k, n - k);
    if (k > 2000) domain("Result outside calculation range");
    let value = 1n;
    for (let index = 1; index <= k; index++) {
      value *= BigInt(n - k + index);
      if (combination) value /= BigInt(index);
      if (value >= LIMIT.bigint) domain("Result outside calculation range");
    }
    return rational(value);
  }

  function rootOf(index, a, config) {
    const n = real(index).x;
    if (n === 0) domain("Root index must be nonzero");
    if (a.im.x === 0) {
      if (n === 2 && a.re.x >= 0) return complex(realRoot(a.re, n));
      if (Number.isSafeInteger(n) && n > 0 && (a.re.x >= 0 || n % 2 === 1)) {
        return complex(realRoot(a.re, n));
      }
      if (Number.isSafeInteger(n) && n < 0 && (a.re.x >= 0 || n % 2 !== 0)) {
        return complex(divide(ONE, realRoot(a.re, -n)));
      }
    }
    return cpow(a, complex(divide(ONE, real(index))), config);
  }

  function checked(a, config) {
    if (!Number.isFinite(a.re.x) || !Number.isFinite(a.im.x) ||
        Math.abs(a.re.x) >= LIMIT.magnitude || Math.abs(a.im.x) >= LIMIT.magnitude) {
      domain("Result outside calculation range");
    }
    if (!config.complex && a.im.x !== 0) domain("Result requires complex mode");
    return a;
  }

  function presentation(a, config) {
    // Output range, after computation. Keep small intermediate terms for quadrature.
    if (!config.extendedRange && (Math.abs(a.re.x) < 1e-99 || Math.abs(a.im.x) < 1e-99)) {
      a = complex(Math.abs(a.re.x) < 1e-99 ? ZERO : a.re,
        Math.abs(a.im.x) < 1e-99 ? ZERO : a.im, a.metadata);
    }
    const result = {
      value: a.re.x,
      im: a.im.x,
      exact: notation(a, config, true),
      decimal: notation(a, config, false),
      precision: a.re.terms && a.im.terms ? "exact" : "approximate"
    };
    if (a.re.terms) result.realTerms = serialTerms(a.re.terms);
    if (a.im.terms) result.imaginaryTerms = serialTerms(a.im.terms);
    if (a.metadata) Object.assign(result, a.metadata);
    return result;
  }

  function serialTerms(terms) {
    return terms.map(({ n, d, rad, pi }) => [String(n), String(d), String(rad), pi]);
  }

  function restoreTerms(items, numericValue) {
    if (!Array.isArray(items) || items.length > LIMIT.terms) return scalar(numericValue);
    const terms = [];
    for (const item of items) {
      if (!Array.isArray(item) || item.length !== 4 ||
          typeof item[0] !== "string" || !/^-?\d{1,180}$/.test(item[0]) ||
          typeof item[1] !== "string" || !/^\d{1,180}$/.test(item[1]) ||
          typeof item[2] !== "string" || !/^\d{1,9}$/.test(item[2]) ||
          !Number.isInteger(item[3])) return scalar(numericValue);
      const n = BigInt(item[0]), d = BigInt(item[1]), rad = BigInt(item[2]);
      if (d < 1n || rad < 1n) return scalar(numericValue);
      terms.push(term(n, d, rad, item[3]));
    }
    const restored = fromTerms(combineTerms(terms), numericValue);
    return Math.abs(restored.x - numericValue) <= 4e-15 * Math.abs(numericValue) ? restored : scalar(numericValue);
  }

  function readVariable(input) {
    if (typeof input === "number" && Number.isFinite(input)) {
      if (input < 0) return complex(negate(exactDecimal(String(-input))));
      return complex(exactDecimal(String(input)));
    }
    if (input && Number.isFinite(input.value) &&
        (input.im === undefined || Number.isFinite(input.im))) {
      return complex(restoreTerms(input.realTerms, input.value), restoreTerms(input.imaginaryTerms, input.im || 0));
    }
    domain("Invalid stored value");
  }

  function compactFactors(name) {
    if (!/^(?:preans|ans|pi|[a-fmxyzi])+$/i.test(name)) return null;
    return name.match(/preans|ans|pi|[a-fmxyzi]/gi);
  }

  function fromVariable(name, state) {
    const key = name.toLowerCase();
    if (key === "pi" || name === "π") return complex(PI);
    if (name === "e") return numeric(Math.E);
    if (key === "i") {
      if (!state.config.complex) domain("i requires complex mode");
      return complex(ZERO, ONE);
    }
    if (name === "∞") domain("Infinity outside calculation range");
    if (["random", "ran#", "rand"].includes(key)) return randomValue([], state);
    if (Object.hasOwn(state.vars, key)) return state.vars[key];
    if (/^(?:[a-fmxyz]|ans|preans)$/.test(key)) return complex(ZERO);
    syntax("Unknown variable " + name);
  }

  function settings(options) {
    const angle = String(options.angle || "DEG").toUpperCase();
    if (!Object.hasOwn(angleUnits, angle)) syntax("Unknown angle unit");
    const format = String(options.format || options.numberFormat || "NORM2").toUpperCase().replace(/\s/g, "");
    const outputDigits = options.digits ?? options.precision;
    return {
      angle, complex: Boolean(options.complex), extendedRange: options.extendedRange === true,
      format: ["FIX", "SCI", "NORM1", "NORM2"].includes(format) ? format : "NORM2",
      digits: Number.isInteger(outputDigits) ? Math.max(0, Math.min(15, outputDigits)) : null,
      random: typeof options.random === "function" ? options.random : Math.random,
      solving: false
    };
  }

  function stateFor(options) {
    const vars = Object.create(null);
    if (options.vars && typeof options.vars === "object") {
      const entries = Object.entries(options.vars);
      if (entries.length > 80) error("Stack ERROR", "Too many variables");
      for (const [name, value] of entries) vars[name.toLowerCase()] = readVariable(value);
    }
    return { vars, config: settings(options), work: LIMIT.work };
  }

  function numberText(value, config, a = scalar(value)) {
    if (value === 0) {
      if (config.format === "FIX") return value.toFixed(config.digits ?? 2);
      if (config.format === "SCI") return value.toExponential(Math.max(0, (config.digits || 10) - 1));
      return "0";
    }
    if (config.format === "FIX" && Math.abs(value) < 1e21) {
      const digits = config.digits ?? 2;
      return roundValue(a, digits, false).x.toFixed(digits);
    }
    if (config.format === "SCI") {
      const digits = config.digits || 10;
      return roundValue(a, digits, true).x.toExponential(Math.max(0, digits - 1));
    }
    const digits = config.digits || 10;
    const magnitude = Math.abs(value);
    if (magnitude >= 1e10 || magnitude < (config.format === "NORM1" ? 1e-2 : 1e-9)) {
      return value.toExponential(digits - 1).replace(/(?:\.(\d*?[1-9])0+|\.0+)(e)/, (_, decimal, e) => (decimal ? "." + decimal : "") + e);
    }
    return String(Number(value.toPrecision(digits)));
  }

  function termText(item) {
    const n = item.n < 0n ? -item.n : item.n;
    const radical = item.rad === 1n ? "" : "√" + item.rad;
    const positivePi = item.pi > 0 ? "π" + (item.pi === 1 ? "" : "^" + item.pi) : "";
    const negativePi = item.pi < 0 ? "π" + (item.pi === -1 ? "" : "^" + -item.pi) : "";
    const top = (n !== 1n || !radical && !positivePi ? String(n) : "") + radical + positivePi;
    const bottom = (item.d === 1n ? "" : String(item.d)) + negativePi;
    return top + (bottom ? "/" + bottom : "");
  }

  function scalarText(a, config) {
    if (!a.terms) return numberText(a.x, config);
    if (a.terms.length === 0) return "0";
    return a.terms.map((item, index) => (item.n < 0n ? "-" : index ? "+" : "") + termText(item)).join("");
  }

  function notation(a, config, exact) {
    const re = exact ? scalarText(a.re, config) : numberText(a.re.x, config, a.re);
    if (a.im.x === 0) return re;
    const negative = a.im.x < 0;
    const magnitude = negative ? negate(a.im) : a.im;
    let coefficient = exact ? scalarText(magnitude, config) : numberText(magnitude.x, config, magnitude);
    if (coefficient === "1") coefficient = "";
    else if (exact && magnitude.terms?.length > 1) coefficient = "(" + coefficient + ")";
    return (a.re.x === 0 ? "" : re) + (negative ? "-" : a.re.x === 0 ? "" : "+") + coefficient + "i";
  }

  function dmsParts(a) {
    const neg = a.x < 0;
    const seconds = Math.round(Math.abs(a.x) * 3600 * 1e6) / 1e6;
    const degrees = Math.floor(seconds / 3600);
    const minutes = Math.floor(seconds / 60) % 60;
    const rest = Math.round((seconds % 60) * 1e6) / 1e6;
    return { degrees: neg ? -degrees : degrees, minutes, seconds: rest, negative: neg,
      text: (neg ? "-" : "") + degrees + "°" + minutes + "′" + rest + "″" };
  }

  function quotientRemainder(a, b) {
    if (b.x === 0) domain("Division by zero");
    if (a.x < 0 || b.x <= 0 || a.x >= 1e10 || b.x >= 1e10) return complex(divide(a, b));
    const answer = integerPart(divide(a, b), Math.trunc);
    const rest = add(a, negate(multiply(b, answer)));
    return complex(answer, ZERO, { quotient: answer.x, remainder: rest.x });
  }

  function integerPart(a, operation) {
    const q = fraction(a);
    if (q) {
      const rem = q.n % q.d;
      const correction = operation === Math.floor && rem < 0n ? -1n :
        operation === Math.ceil && rem > 0n ? 1n : 0n;
      return rational(q.n / q.d + correction);
    }
    const value = operation(a.x);
    if (!Number.isFinite(value)) domain("Result outside calculation range");
    return rational(BigInt(value));
  }

  function factorization(a) {
    let value = whole(a, "a positive integer");
    if (value < 2 || value >= 1e10) domain("Factorization requires an integer from 2 through 9999999999");
    const factors = [];
    for (let candidate = 2; candidate * candidate <= value; candidate += candidate === 2 ? 1 : 2) {
      if (value % candidate !== 0) continue;
      let multiplicity = 0;
      while (value % candidate === 0) {
        value /= candidate;
        multiplicity++;
      }
      factors.push(String(candidate) + (multiplicity === 1 ? "" : "^" + multiplicity));
    }
    if (value > 1) factors.push(String(value));
    return complex(a, ZERO, { factors: factors.join(" × ") });
  }

  function randomValue(args, state) {
    if (state.config.solving) domain("Random values cannot be used in numerical calculations");
    const u = state.config.random();
    if (!Number.isFinite(u) || u < 0 || u >= 1) domain("Invalid random source");
    if (args.length === 0) return complex(rational(BigInt(Math.floor(1000 * u)), 1000n));
    const low = whole(real(args[0]));
    const high = whole(real(args[1]));
    if (high <= low || high - low >= 1e10 || Math.abs(low) >= 1e10 || Math.abs(high) >= 1e10) {
      domain("Random integer bounds outside supported range");
    }
    return complex(rational(BigInt(low + Math.floor((high - low + 1) * u))));
  }

  function exponential(a, config) {
    if (a.im.x === 0) return a.re.x === 0 ? complex(ONE) : numeric(Math.exp(a.re.x));
    return rectangular(a.re.x === 0 ? ONE : scalar(Math.exp(a.re.x)), convertAngle(a.im, "RAD", config), config);
  }

  function logarithm(a, base, config) {
    if (base.x <= 0 || base.x === 1) domain("Invalid logarithm base");
    if (a.im.x === 0 && a.re.x > 0) {
      if (a.re.x === 1) return complex(ZERO);
      const q = fraction(a.re);
      const b = fraction(base);
      if (q && b && q.n === b.n && q.d === b.d) return complex(ONE);
      const value = Math.log(a.re.x) / Math.log(base.x);
      const integer = Math.round(value);
      if (q && b && Math.abs(value - integer) < 1e-12 && Math.abs(integer) <= 100) {
        const candidate = fraction(intPower(complex(base), integer).re);
        if (candidate && candidate.n === q.n && candidate.d === q.d) return complex(rational(BigInt(integer)));
      }
      return numeric(value);
    }
    if (!config.complex || a.re.x === 0 && a.im.x === 0) domain("Outside the logarithm domain");
    return numeric(Math.log(Math.hypot(a.re.x, a.im.x)) / Math.log(base.x),
      Math.atan2(a.im.x, a.re.x) / Math.log(base.x));
  }

  function roundValue(a, digits, significant) {
    const magnitude = Math.abs(a.x);
    const q = fraction(a);
    if (significant && magnitude > 0) digits -= 1 + Math.floor(Math.log10(magnitude));
    if (digits < -99 || digits > 150 || magnitude === 0) return a;
    if (q) {
      const scale = 10n ** BigInt(Math.abs(digits));
      const n = (q.n < 0n ? -q.n : q.n) * (digits >= 0 ? scale : 1n);
      const d = q.d * (digits >= 0 ? 1n : scale);
      const rounded = (n + d / 2n) / d * (q.n < 0n ? -1n : 1n);
      return digits >= 0 ? rational(rounded, scale) : rational(rounded * scale);
    }
    const scale = 10 ** digits;
    const rounded = Math.sign(a.x) * Math.round(magnitude * scale) / scale;
    return rounded < 0 ? negate(exactDecimal(String(-rounded))) : exactDecimal(String(rounded));
  }

  function evaluateCall(name, nodes, state, depth) {
    const lower = name.toLowerCase();
    const key = Object.hasOwn(names, lower) ? names[lower] :
      ["Σ", "∑"].includes(name) ? "sum" : ["Π", "∏"].includes(name) ? "prod" : name === "∫" ? "integral" : lower;
    const lazy = ["sum", "prod", "diff", "integral"].includes(key);
    const config = state.config;
    const args = nodes.map((node, index) => lazy && index === 0 ? node : run(node, state, depth + 1));
    function arity(...counts) {
      if (!counts.includes(args.length)) syntax(name + " expects " + counts.join(" or ") + " arguments");
    }
    function unary() {
      arity(1);
      return real(args[0]);
    }
    function pair() {
      arity(2);
      return args.map(real);
    }
    switch (key) {
      case "sum":
      case "prod":
        arity(3);
        return finiteSeries(key, args, state, depth);
      case "diff":
        arity(2, 3);
        return calculus(key, args, state, depth);
      case "integral":
        arity(3, 4);
        return calculus(key, args, state, depth);
      case "sqrt":
        arity(1);
        return rootOf(complex(rational(2n)), args[0], config);
      case "cbrt":
        arity(1);
        return rootOf(complex(rational(3n)), args[0], config);
      case "root":
        arity(2);
        return rootOf(args[0], args[1], config);
      case "frac":
        arity(2);
        return cdiv(args[0], args[1]);
      case "mixed": {
        arity(3);
        const integer = real(args[0]);
        const part = divide(real(args[1]), real(args[2]));
        return complex(add(integer, integer.x < 0 ? negate(part) : part));
      }
      case "log":
        arity(1, 2);
        return args.length === 1 ? logarithm(args[0], rational(10n), config) : logarithm(args[1], real(args[0]), config);
      case "ln":
        arity(1);
        return logarithm(args[0], scalar(Math.E), config);
      case "exp":
        arity(1);
        return exponential(args[0], config);
      case "sin": case "cos": case "tan":
        return complex(trig(key, unary(), config));
      case "asin": case "acos": case "atan":
        return complex(invTrig(key, unary(), config));
      case "sinh": case "cosh": case "tanh": case "asinh": case "acosh": case "atanh":
        return numeric(Math[key](unary().x));
      case "abs":
        arity(1);
        return complex(absolute(args[0]));
      case "arg":
        arity(1);
        return complex(argument(args[0], config));
      case "re":
        arity(1);
        return complex(args[0].re);
      case "im":
        arity(1);
        return complex(args[0].im);
      case "conj":
        arity(1);
        return complex(args[0].re, negate(args[0].im));
      case "polar": {
        const [radius, angle] = pair();
        if (!config.complex) domain("Polar numbers require complex mode");
        return rectangular(radius, angle, config);
      }
      case "pol": {
        const [x, y] = pair();
        const z = complex(x, y);
        const r = absolute(z);
        const theta = r.x === 0 ? ZERO : argument(z, config);
        return complex(r, ZERO, { r: r.x, theta: theta.x, rExact: scalarText(r, config),
          thetaExact: scalarText(theta, config) });
      }
      case "rec": {
        const [radius, angle] = pair();
        if (radius.x < 0) domain("Radius must be nonnegative");
        const { re: x, im: y } = rectangular(radius, angle, config);
        return complex(x, ZERO, { x: x.x, y: y.x, xExact: scalarText(x, config), yExact: scalarText(y, config) });
      }
      case "deg": case "rad": case "gra":
        return complex(convertAngle(unary(), key.toUpperCase(), config));
      case "dms": {
        arity(1, 2, 3);
        const degrees = real(args[0]);
        const minutes = args[1] ? real(args[1]) : ZERO;
        const seconds = args[2] ? real(args[2]) : ZERO;
        if (minutes.x < 0 || seconds.x < 0) domain("Minutes and seconds must be nonnegative");
        let part = add(divide(minutes, rational(60n)), divide(seconds, rational(3600n)));
        if (degrees.x < 0) part = negate(part);
        const result = add(degrees, part);
        return complex(result, ZERO, { dms: dmsParts(result) });
      }
      case "ncr": case "npr": {
        const [n, k] = pair();
        return complex(arrangement(n, k, key === "ncr"));
      }
      case "gcd": case "lcm": {
        const numbers = pair().map(item => whole(item));
        if (numbers.some(a => Math.abs(a) >= 1e10 || key === "lcm" && a < 0)) {
          domain("Integer arguments outside the supported range");
        }
        const [a, b] = numbers.map(BigInt);
        const d = gcd(a, b);
        if (key === "gcd" || d === 0n) return complex(rational(d));
        const common = (a / d) * b;
        return complex(rational(common < 0n ? -common : common));
      }
      case "rem": case "remainder": case "mod": {
        const [a, b] = pair();
        const q = integerPart(divide(a, b), key === "mod" ? Math.floor : Math.trunc);
        return complex(add(a, negate(multiply(b, q))));
      }
      case "divr":
        return quotientRemainder(...pair());
      case "int": case "intg": case "ceil": {
        const a = unary();
        const f = key === "int" ? Math.trunc : key === "intg" ? Math.floor : Math.ceil;
        return complex(integerPart(a, f));
      }
      case "factor":
        return factorization(unary());
      case "rnd":
        return complex(roundValue(unary(), config.format === "FIX" ? config.digits ?? 2 :
          config.format === "SCI" ? config.digits || 10 : 10, config.format !== "FIX"));
      case "round": {
        arity(1, 2);
        const digits = args[1] ? whole(real(args[1])) : 0;
        if (digits < -99 || digits > 99) domain("Rounding precision outside supported range");
        return complex(roundValue(real(args[0]), digits, false));
      }
      case "random":
        arity(0);
        return randomValue(args, state);
      case "randint":
        arity(2);
        return randomValue(args, state);
      default:
        if (compactFactors(name) || Object.hasOwn(state.vars, lower)) {
          arity(1);
          return cmul(fromVariable(name, state), args[0]);
        }
        syntax("Unknown function " + name);
    }
  }


  function run(node, state, depth = 0) {
    if (--state.work < 0 || depth > LIMIT.depth) error("Stack ERROR", "Calculation budget exceeded");
    const config = state.config;
    if (node.type === "literal") return checked(node.value, config);
    if (node.type === "variable") return checked(fromVariable(node.name, state), config);
    if (node.type === "call") return checked(evaluateCall(node.name, node.args, state, depth), config);
    if (node.type === "unary") {
      const a = run(node.arg, state, depth + 1);
      if (node.text === "+" || a.metadata?.dms === undefined) return node.text === "-" ? cneg(a) : a;
      const result = negate(a.re);
      return complex(result, ZERO, { dms: dmsParts(result) });
    }
    if (node.type === "postfix") {
      const a = run(node.arg, state, depth + 1);
      switch (node.text) {
        case "!": {
          const n = whole(real(a), "a nonnegative integer");
          if (n < 0 || n > 69) domain("Factorial requires an integer from 0 to 69");
          return checked(complex(arrangement(rational(BigInt(n)), rational(BigInt(n)), false)), config);
        }
        case "%":
          return checked(cdiv(a, complex(rational(100n))), config);
        case "²": case "³": case "⁻¹":
          return checked(intPower(a, node.text === "²" ? 2 : node.text === "³" ? 3 : -1), config);
        case "°": case "ʳ": case "ᵍ":
          return checked(complex(convertAngle(real(a), node.text === "°" ? "DEG" : node.text === "ʳ" ? "RAD" : "GRA", config)), config);
      }
    }
    const a = run(node.left, state, depth + 1);
    if (node.text === ":") {
      state.vars.preans = state.vars.ans || complex(ZERO);
      state.vars.ans = a;
      return run(node.right, state, depth + 1);
    }
    if (node.text === "=") syntax("Use SOLVE to evaluate an equation");
    const b = run(node.right, state, depth + 1);
    let answer;
    switch (node.text) {
      case "+": answer = cadd(a, b); break;
      case "-": answer = cadd(a, cneg(b)); break;
      case "*": case "·": case "implicit": answer = cmul(a, b); break;
      case "/": answer = cdiv(a, b); break;
      case "÷R": answer = quotientRemainder(real(a), real(b)); break;
      case "^": answer = cpow(a, b, config); break;
      case "ncr": case "npr": answer = complex(arrangement(real(a), real(b), node.text === "ncr")); break;
      case "∠":
        if (!config.complex) domain("Polar numbers require complex mode");
        answer = rectangular(real(a), real(b), config);
        break;
      default: syntax("Unsupported operator " + node.text);
    }
    if (!answer.metadata && answer.im.x === 0 && (a.metadata?.dms || b.metadata?.dms)) {
      answer.metadata = { dms: dmsParts(answer.re) };
    }
    return checked(answer, config);
  }

  function finiteSeries(key, args, state, depth) {
    const [body, begin, end] = args;
    const lo = whole(real(begin), "an integer lower bound");
    const hi = whole(real(end), "an integer upper bound");
    if (lo > hi) domain("The lower bound exceeds the upper bound");
    if (hi - lo >= LIMIT.sum) error("Stack ERROR", "Series has too many terms");
    const old = state.vars.x;
    const count = hi - lo + 1;
    let result = complex(key === "sum" ? ZERO : ONE);
    try {
      for (let index = 0; index < count; index++) {
        state.vars.x = complex(rational(BigInt(lo + index)));
        const value = run(body, state, depth + 1);
        result = checked(key === "sum" ? cadd(result, value) : cmul(result, value), state.config);
      }
      return result;
    } finally {
      if (old === undefined) delete state.vars.x;
      else state.vars.x = old;
    }
  }

  function numericalScope(state, task) {
    const x = state.vars.x;
    const old = state.config.solving;
    state.config.solving = true;
    try {
      return task();
    } finally {
      state.config.solving = old;
      if (x === undefined) delete state.vars.x;
      else state.vars.x = x;
    }
  }

  function differentiate(f, point, tolerance) {
    let step = Math.max(1, Math.abs(point)) / 128;
    const center = f(point);
    let previous;
    for (let index = 0; index < 16; index++, step /= 2) {
      if (point + step === point || point - step === point) break;
      const lo = f(point - step);
      const hi = f(point + step);
      const width = (point + step) - (point - step);
      const central = add(hi, negate(lo)).x / width;
      const highRise = add(hi, negate(center));
      const lowRise = add(lo, negate(center));
      const slopeGap = add(highRise, lowRise).x / step;
      if (previous) {
        const result = central + (central - previous.central) / 3;
        const jump = 2 * slopeGap - previous.slopeGap;
        const precision = center.terms && lo.terms && hi.terms ? 0 :
          64 * Number.EPSILON * Math.max(Math.abs(center.x), Math.abs(lo.x), Math.abs(hi.x)) / step;
        if (Math.abs(jump) <= Math.max(tolerance * 8 * Math.max(1, Math.abs(result)), precision) &&
            previous.extrapolated !== undefined &&
            Math.abs(result - previous.extrapolated) <= Math.max(tolerance * Math.max(1, Math.abs(result)), precision)) {
          return result;
        }
        previous = { central, slopeGap, extrapolated: result };
      } else {
        previous = { central, slopeGap };
      }
    }
    domain("Derivative did not converge");
  }

  // Positive nodes and weights of the embedded Gauss 7 / Kronrod 15 rule.
  const KX = [0.9914553711208126, 0.9491079123427585, 0.8648644233597691, 0.7415311855993945,
    0.5860872354676911, 0.4058451513773972, 0.2077849550078985];
  const KW = [0.0229353220105292, 0.0630920926299786, 0.1047900103222502, 0.1406532597155259,
    0.1690047266392679, 0.1903505780647854, 0.2044329400752989, 0.2094821410847278];
  const GW = [0.1294849661688697, 0.2797053914892767, 0.3818300505051189, 0.4179591836734694];

  // A grid can miss a narrow peak entirely. Probe translations appearing in
  // the integrand and refine the partition where a probe finds a sharp peak.
  function landmarks(node, state, out = new Set([0])) {
    if (!node || out.size > 12) return out;
    if (node.type === "binary" && ["+", "-"].includes(node.text)) {
      const {left, right, text} = node;
      for (const [variable, offset] of [[left, right], [right, left]]) {
        if (variable.type !== "variable" || variable.name.toLowerCase() !== "x") continue;
        const v = offset.type === "literal" ? offset.value : offset.type === "variable" ?
          state.vars[offset.name.toLowerCase()] : null;
        if (v) out.add((text === "-" ? 1 : -1) * v.re.x);
      }
    }
    for (const child of node.args || [node.left, node.right, node.arg]) landmarks(child, state, out);
    return out;
  }
  function integrate(f, lower, upper, tolerance, probes) {
    if (lower === upper) return 0;
    if (lower > upper) return -integrate(f, upper, lower, tolerance, probes);
    let evaluations = 0;
    function region(fn, left, right, tol, depth) {
      const midpoint = (left + right) / 2;
      const half = (right - left) / 2;
      if (++evaluations > 4200 || midpoint === left || midpoint === right) domain("Integral did not converge");
      const center = fn(midpoint);
      let fine = KW[7] * center;
      let coarse = GW[3] * center;
      let size = KW[7] * Math.abs(center);
      for (let index = 0; index < KX.length; index++) {
        const dx = half * KX[index];
        const lo = fn(midpoint - dx);
        const hi = fn(midpoint + dx);
        const pair = lo + hi;
        fine += KW[index] * pair;
        size += KW[index] * (Math.abs(lo) + Math.abs(hi));
        if (index % 2 === 1) coarse += GW[(index - 1) / 2] * pair;
      }
      const integral = fine * half;
      const discrepancy = Math.abs(fine - coarse) * half;
      if (discrepancy <= Math.max(tol, 2e-13 * size * half) || discrepancy <= tolerance * 0.015 && depth > 20) {
        return integral;
      }
      if (depth >= 46) domain("Integral did not converge");
      return region(fn, left, midpoint, tol / 2, depth + 1) + region(fn, midpoint, right, tol / 2, depth + 1);
    }
    function endpointSingularity(endpoint) {
      try {
        f(endpoint);
        return false;
      } catch (err) {
        if (err.code === "Math ERROR" && !/Random/.test(err.message)) return true;
        throw err;
      }
    }
    function endpointRegion(from, to, tol) {
      if (!endpointSingularity(from)) return region(f, Math.min(from, to), Math.max(from, to), tol, 0);
      const width = to - from;
      const transformed = t => f(from + width * t * t) * 2 * Math.abs(width) * t;
      return region(transformed, 0, 1, tol, 0);
    }
    const parts = 8;
    const increment = (upper - lower) / parts;
    if (lower + increment === lower || upper - increment === upper) return (upper - lower) * f((lower + upper) / 2);
    let sum = 0;
    for (let index = 0; index < parts; index++) {
      const lo = lower + index * increment;
      const hi = index + 1 === parts ? upper : lower + (index + 1) * increment;
      const cuts = new Set([lo, hi]);
      for (const x of probes) {
        if (x < lo || x > hi || (x === lower || x === upper) && endpointSingularity(x)) continue;
        const height = Math.abs(f(x));
        for (const sign of [-1, 1]) {
          const limit = sign < 0 ? x - lo : hi - x;
          let delta = limit / 100;
          if (!delta || !height || !Number.isFinite(height)) continue;
          while (delta > 0 && x + sign * delta !== x && Math.abs(f(x + sign * delta)) < height * 0.01) {
            cuts.add(x); cuts.add(x + sign * delta);
            if (delta < limit * 1e-14) break;
            delta /= 8;
          }
        }
      }
      const knots = [...cuts].sort((a, b) => a - b);
      const tol = tolerance / (parts * (knots.length - 1));
      for (let j = 1; j < knots.length; j++) {
        const a = knots[j - 1], b = knots[j];
        if (a === lower) sum += endpointRegion(a, b, tol);
        else if (b === upper) sum += endpointRegion(b, a, tol);
        else sum += region(f, a, b, tol, 0);
      }
    }
    return sum;
  }

  function calculus(key, args, state, depth) {
    const [body, point, end, requested] = args;
    const t = key === "diff" ? end : requested;
    const tolerance = t === undefined ? 1e-9 : real(t).x;
    if (!(tolerance >= 1e-14 && tolerance <= 0.1)) domain("Invalid numerical tolerance");
    return numericalScope(state, () => {
      const f = x => {
        state.vars.x = key === "diff" ? readVariable(x) : numeric(x);
        return real(run(body, state, depth + 1));
      };
      return numeric(key === "diff" ? differentiate(f, real(point).x, tolerance) :
        integrate(x => f(x).x, real(point).x, real(end).x, tolerance, landmarks(body, state)));
    });
  }

  function evaluate(expression, options = {}) {
    if (!options || typeof options !== "object") syntax("Invalid calculation options");
    const state = stateFor(options);
    return presentation(run(parse(expression), state), state.config);
  }

  function solve(expression, seed = 0, options = {}) {
    if (typeof seed !== "number" || !Number.isFinite(seed) || Math.abs(seed) >= LIMIT.magnitude) {
      domain("Invalid starting value");
    }
    if (!options || typeof options !== "object") syntax("Invalid calculation options");
    const tree = parse(expression);
    const state = stateFor(options);
    return numericalScope(state, () => {
      const f = x => {
        if (!Number.isFinite(x) || Math.abs(x) >= LIMIT.magnitude) return NaN;
        state.vars.x = readVariable(x);
        try {
          if (tree.type === "binary" && tree.text === "=") {
            const left = real(run(tree.left, state));
            const right = real(run(tree.right, state));
            return add(left, negate(right)).x;
          }
          return real(run(tree, state)).x;
        } catch (err) {
          if (err.code === "Math ERROR" && !/Random/.test(err.message)) return NaN;
          throw err;
        }
      };
      const result = (value, residual) => ({ value: value === 0 ? 0 : value, residual: residual === 0 ? 0 : residual });
      let x = seed;
      let y = f(x);
      if (y === 0) return result(x, y);
      let reference = Math.abs(y);
      const close = (u, v) => Math.abs(u - v) <= 8e-13 * Math.max(1, Math.abs(u), Math.abs(v));
      if (Number.isFinite(y)) {
        for (let index = 0; index < 80; index++) {
          const h = 1e-5 * Math.max(1, Math.abs(x));
          const left = f(x - h);
          const right = f(x + h);
          let slope = (right - left) / (2 * h);
          if (!Number.isFinite(slope)) slope = Number.isFinite(right) ? (right - y) / h : (y - left) / h;
          if (slope === 0 || !Number.isFinite(slope)) break;
          let dx = -y / slope;
          if (close(x, x + dx) && Math.abs(y) < reference * 1e-8) return result(x, y);
          dx = Math.sign(dx) * Math.min(Math.abs(dx), 10 * Math.max(1, Math.abs(x)));
          let next = x + dx;
          let ny = f(next);
          for (let refine = 0; refine < 14 && (!Number.isFinite(ny) || Math.abs(ny) >= Math.abs(y)); refine++) {
            dx /= 2;
            next = x + dx;
            ny = f(next);
          }
          if (ny === 0) return result(next, ny);
          if (!Number.isFinite(ny) || Math.abs(ny) >= Math.abs(y)) break;
          if (close(x, next) && Math.abs(ny) < reference * 1e-8 && Math.abs(ny / slope) <= Math.abs(dx) * 2) {
            return result(next, ny);
          }
          x = next;
          y = ny;
        }
      }
      let before = seed;
      let after = seed;
      let initialLeft = f(seed);
      let initialRight = initialLeft;
      let distance = Math.max(1e-4, Math.abs(seed) * 0.001);
      function bracket(lo, hi, a, b) {
        if (!Number.isFinite(a) || !Number.isFinite(b) || Math.sign(a) === Math.sign(b)) return null;
        if (a === 0) return result(lo, a);
        if (b === 0) return result(hi, b);
        const base = Math.min(Math.abs(a), Math.abs(b));
        let chosen = Math.abs(a) < Math.abs(b) ? result(lo, a) : result(hi, b);
        for (let index = 0; index < 120; index++) {
          const middle = (lo + hi) / 2;
          if (middle === lo || middle === hi) break;
          const v = f(middle);
          if (!Number.isFinite(v)) return null;
          if (v === 0) return result(middle, v);
          if (Math.abs(v) < Math.abs(chosen.residual)) chosen = result(middle, v);
          if (Math.sign(v) === Math.sign(a)) {
            lo = middle;
            a = v;
          } else {
            hi = middle;
          }
        }
        return Math.abs(chosen.residual) <= base * 1e-5 ? chosen : null;
      }
      for (let sweep = 0; sweep < 60; sweep++, distance *= 1.7) {
        const lo = seed - distance;
        const hi = seed + distance;
        const a = f(lo);
        const b = f(hi);
        if (a === 0) return result(lo, a);
        if (b === 0) return result(hi, b);
        const found = bracket(lo, before, a, initialLeft) || bracket(after, hi, initialRight, b);
        if (found) return found;
        before = lo;
        after = hi;
        initialLeft = a;
        initialRight = b;
      }
      error("Can't Solve", "No converged real solution from this starting value");
    });
  }

  const API = Object.freeze({ evaluate, solve });
  global.TSAMath = API;
  if (typeof module === "object" && module && module.exports) module.exports = API;
})(globalThis);

