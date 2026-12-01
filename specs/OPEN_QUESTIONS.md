# Open design questions

The spec writers raised these questions. Each spec already states a default decision, so a builder can go ahead with the default as written. Settle a question here only if you want something different, and update that spec before building it. The questions are grouped by risk, highest first.

## Verify before release

1. `checksum-ids`: the IBAN length table was written from memory. Check it against the SWIFT IBAN registry before publishing.
2. `md-table`: the East Asian display-width tables are a condensed approximation. Either accept them as normative, or generate them from a specific Unicode version (recommended) and record that version.
3. `password-score`: the 100-word common-password list is hand-picked. Decide whether to replace it with a published list, checking that list's license first.
4. Hand-reasoned test vectors: not every vector was executed. Treat a vector that fails as a possible spec error, check the reasoning, and fix whichever side is wrong. Unexecuted vectors include the `url-normalize` and `email-check` normalization outputs, the `filesize` parse cases, and all `glob-match`, `money-format` and `md-table` vectors.

## API ergonomics

5. `cron-next` and `tz-offset` take integer epoch milliseconds only, so both languages agree exactly. Consider accepting `Date` and `datetime` inputs as a convenience.
6. `business-days` accepts only `YYYY-MM-DD` strings, to avoid time zone pitfalls.
7. `money-format` returns `bigint` in JS. The alternative is to return `number` whenever the value is a safe integer.
8. `safe-json` throws `TypeError` for bad arguments, but returns `ok: false` for bad data. Decide whether it should never throw at all.
9. `group-by-multi` rejects boolean and float keys, because Python dicts merge `True` with `1`. The alternative is to stringify them.
10. `rate-limit` has strict-FIFO `acquire` and no keyed limiters.
11. `url-normalize` defaults: scheme-less input gets `https`, there's no trailing slash, and the root path becomes empty.

## Scope and platform

12. `tz-offset`: Python on Windows has no system time zone database without the `tzdata` package, which the zero-dependency rule excludes, so only `UTC` works there. Options are to accept this, or to offer `tzdata` as an optional extra.
13. `tz-offset` truncates offsets to whole minutes and supports instants from 1900 to 2199.
14. `cron-next` supports fixed UTC offsets only. It composes with `tz-offset` for named zones.
15. `glob-match`: a `**` directly after `{` or `,` acts as `*`, and `a/**` doesn't match `a` itself.
16. `tiny-logger`: floats outside 1e-4 to 1e15, and JS's ordering of integer-like keys, are documented as JS/Python differences rather than solved.
17. `promise-pool`: on fail-fast, JS rejects without waiting for in-flight work, while Python cancels it and awaits it.

## Duplication caused by the zero-dependency rule

18. `env-config` and `dotenv-validate` each carry a copy of the same `.env` parser. `email-check` and `url-normalize` each carry a Punycode encoder. Keep the shared test vectors identical in each pair so the copies can't drift.
19. `env-config`, `args-lite` and `filesize` use `SyntaxError` or custom error classes for parse failures, following the `parse-duration` precedent.
