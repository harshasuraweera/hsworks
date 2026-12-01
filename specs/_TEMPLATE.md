# <name>

Status: specified, not built. npm `@hsworks/<name>`, PyPI `hsworks-<name>`, import `hsworks.<snake_name>`.

## Purpose

Two to four sentences: the problem this library solves, who needs it, and why a tiny zero-dependency version is worth having next to the popular alternatives (name them).

## Draft README

The pitch line, an install snippet for both ecosystems, and three to six usage examples with their exact outputs, for JS and Python. The builder copies this into both package READMEs and turns every example into a test.

## API

### JavaScript

Exact TypeScript signatures for every export, with option names, types and defaults.

### Python

Exact signatures for every export, in snake_case with keyword-only options. Say how results are returned, for example as a frozen dataclass.

## Behaviour

Numbered rules precise enough that two independent implementations give identical output, including tie-breaks, ordering, rounding and Unicode handling.

## Errors

| Condition | JS | Python |
| --- | --- | --- |
| wrong argument type | `TypeError` | `TypeError` |
| bad value | `RangeError` | `ValueError` |

## Edge cases

A list of the inputs that must be handled and tested: empty input, Unicode, boundaries, huge or hostile input, null/None, NaN.

## Test vectors

A table of shared input to expected output pairs. Both languages must pass the same vectors.

## Language differences

Any unavoidable JS/Python differences, each with the reason it can't be avoided.

## Out of scope

Features deliberately left out, so the library stays small.
