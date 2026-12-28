// Descriptions for formula autocomplete, the function list and the formula explainer.
// One line per function: NAME|arguments|what it does.

export type FunctionCategory = 'Maths' | 'Statistics' | 'Logical' | 'Text' | 'Date and time' | 'Lookup' | 'Financial' | 'Dynamic arrays' | 'Information'
export interface FunctionInfo { name: string; category: FunctionCategory; syntax: string; description: string }

const TABLE: Record<FunctionCategory, string> = {
  Maths: `
SUM|number1, [number2], …|Adds numbers and ranges.
PRODUCT|number1, [number2], …|Multiplies all the numbers.
ABS|number|The number without its sign.
ROUND|number, digits|Rounds to the given number of decimals (half up).
ROUNDUP|number, digits|Rounds away from zero.
ROUNDDOWN|number, digits|Rounds towards zero.
MROUND|number, multiple|Rounds to the nearest multiple.
INT|number|Rounds down to the whole number below.
TRUNC|number, [digits]|Cuts off decimals without rounding.
CEILING|number, [significance]|Rounds up to a multiple.
CEILING.MATH|number, [significance]|Rounds up to a multiple (newer form).
FLOOR|number, [significance]|Rounds down to a multiple.
FLOOR.MATH|number, [significance]|Rounds down to a multiple (newer form).
EVEN|number|Rounds up to the next even number.
ODD|number|Rounds up to the next odd number.
MOD|number, divisor|The remainder after division.
QUOTIENT|number, divisor|The whole-number part of a division.
POWER|number, power|A number raised to a power.
SQRT|number|Square root.
EXP|number|e raised to a power.
LN|number|Natural logarithm.
LOG|number, [base]|Logarithm, base 10 unless given.
LOG10|number|Base-10 logarithm.
SIGN|number|1, 0 or -1 for positive, zero or negative.
PI||The number π.
RAND||A random number from 0 to 1 (changes on every recalculation).
RANDBETWEEN|bottom, top|A random whole number in a range.
FACT|number|Factorial (5! = 120).
GCD|number1, [number2], …|Greatest common divisor.
LCM|number1, [number2], …|Least common multiple.
COMBIN|n, k|Ways to choose k items from n.
PERMUT|n, k|Ordered arrangements of k items from n.
SUMSQ|number1, [number2], …|Sum of squares.
SUMPRODUCT|array1, [array2], …|Multiplies matching items and adds the results.
SUBTOTAL|function_num, range, …|A total by code: 1 average, 2 count, 9 sum, 4 max, 5 min…
DEGREES|angle|Radians to degrees.
RADIANS|angle|Degrees to radians.
SIN|angle|Sine of an angle in radians.
COS|angle|Cosine of an angle in radians.
TAN|angle|Tangent of an angle in radians.
ASIN|number|Arcsine, in radians.
ACOS|number|Arccosine, in radians.
ATAN|number|Arctangent, in radians.
ATAN2|x, y|Arctangent of x and y coordinates.`,
  Statistics: `
AVERAGE|number1, [number2], …|The mean of the numbers.
AVERAGEA|value1, [value2], …|Mean counting TRUE as 1 and text as 0.
AVERAGEIF|range, criteria, [average_range]|Mean of cells that meet one condition.
AVERAGEIFS|average_range, range1, criteria1, …|Mean of cells that meet several conditions.
COUNT|value1, [value2], …|How many numbers.
COUNTA|value1, [value2], …|How many cells are not empty.
COUNTBLANK|range|How many cells are empty.
COUNTIF|range, criteria|How many cells meet a condition, e.g. ">100" or "Pen*".
COUNTIFS|range1, criteria1, …|How many rows meet several conditions.
SUMIF|range, criteria, [sum_range]|Adds the cells that meet a condition.
SUMIFS|sum_range, range1, criteria1, …|Adds cells that meet several conditions.
MAX|number1, [number2], …|The largest number.
MAXA|value1, …|Largest value counting TRUE as 1.
MAXIFS|max_range, range1, criteria1, …|Largest value that meets conditions.
MIN|number1, [number2], …|The smallest number.
MINA|value1, …|Smallest value counting TRUE as 1.
MINIFS|min_range, range1, criteria1, …|Smallest value that meets conditions.
MEDIAN|number1, …|The middle value.
MODE|number1, …|The most frequent value.
MODE.SNGL|number1, …|The most frequent value.
LARGE|array, k|The k-th largest value.
SMALL|array, k|The k-th smallest value.
RANK|number, ref, [order]|Position of a number in a list (same as RANK.EQ).
RANK.EQ|number, ref, [order]|Position of a number in a list; 0 = largest first.
PERCENTILE|array, k|Value at the k-th percentile (0 to 1).
PERCENTILE.INC|array, k|Value at the k-th percentile, inclusive.
QUARTILE|array, quart|Quartile 0–4 of a data set.
QUARTILE.INC|array, quart|Quartile 0–4, inclusive.
STDEV|number1, …|Standard deviation of a sample.
STDEV.S|number1, …|Standard deviation of a sample.
STDEV.P|number1, …|Standard deviation of a whole population.
STDEVP|number1, …|Standard deviation of a whole population.
VAR|number1, …|Variance of a sample.
VAR.S|number1, …|Variance of a sample.
VAR.P|number1, …|Variance of a whole population.
VARP|number1, …|Variance of a whole population.
GEOMEAN|number1, …|Geometric mean.
HARMEAN|number1, …|Harmonic mean.
AVEDEV|number1, …|Average distance from the mean.
DEVSQ|number1, …|Sum of squared distances from the mean.
CORREL|array1, array2|Correlation between two lists (-1 to 1).
SLOPE|known_y, known_x|Slope of the best straight line.
INTERCEPT|known_y, known_x|Where the best straight line crosses zero.
FORECAST|x, known_y, known_x|Predicts a value on the best straight line.
FORECAST.LINEAR|x, known_y, known_x|Predicts a value on the best straight line.`,
  Logical: `
IF|test, value_if_true, [value_if_false]|One value when a test is true, another when it isn't.
IFS|test1, value1, [test2, value2], …|The value for the first test that is true.
IFERROR|value, value_if_error|A fallback when a formula gives an error.
IFNA|value, value_if_na|A fallback when a lookup finds nothing (#N/A).
SWITCH|expression, value1, result1, …, [default]|Picks a result by matching a value.
AND|test1, [test2], …|TRUE when every test is true.
OR|test1, [test2], …|TRUE when any test is true.
XOR|test1, [test2], …|TRUE when an odd number of tests are true.
NOT|test|Reverses TRUE and FALSE.
TRUE||The value TRUE.
FALSE||The value FALSE.
CHOOSE|index, value1, value2, …|Picks a value by its position.`,
  Information: `
ISBLANK|value|TRUE when the cell is empty.
ISNUMBER|value|TRUE for numbers.
ISTEXT|value|TRUE for text.
ISNONTEXT|value|TRUE for anything that isn't text.
ISLOGICAL|value|TRUE for TRUE or FALSE.
ISERROR|value|TRUE for any error.
ISERR|value|TRUE for any error except #N/A.
ISNA|value|TRUE for #N/A.
ISEVEN|number|TRUE for even numbers.
ISODD|number|TRUE for odd numbers.
NA||Gives #N/A on purpose.
N|value|A value as a number (text becomes 0).
T|value|A value as text (numbers become empty).`,
  Text: `
CONCAT|text1, [text2], …|Joins texts together.
CONCATENATE|text1, [text2], …|Joins texts together (older form).
TEXTJOIN|delimiter, ignore_empty, text1, …|Joins texts with a separator.
LEFT|text, [count]|Characters from the start.
RIGHT|text, [count]|Characters from the end.
MID|text, start, count|Characters from the middle.
LEN|text|Number of characters.
TRIM|text|Removes extra spaces.
CLEAN|text|Removes non-printing characters.
UPPER|text|CAPITALS.
LOWER|text|small letters.
PROPER|text|Capitalises Each Word.
SUBSTITUTE|text, old, new, [instance]|Replaces text by matching it.
REPLACE|text, start, count, new|Replaces text by position.
FIND|find, within, [start]|Position of text (case-sensitive).
SEARCH|find, within, [start]|Position of text (ignores case, allows * and ?).
REPT|text, times|Repeats text.
EXACT|text1, text2|TRUE when two texts match exactly.
TEXT|value, format|A number or date as formatted text, e.g. "dd-mm-yyyy".
VALUE|text|Text that looks like a number, as a number.
NUMBERVALUE|text, [decimal_sep], [group_sep]|Text to a number with your own separators.
FIXED|number, [decimals], [no_commas]|A number rounded and written as text.
DOLLAR|number, [decimals]|A number written as ₹ currency text.
CHAR|number|The character for a code (1–255).
CODE|text|The code of the first character.
UNICHAR|number|The Unicode character for a number.
UNICODE|text|The Unicode number of the first character.
TEXTBEFORE|text, delimiter, [instance]|Text before a delimiter.
TEXTAFTER|text, delimiter, [instance]|Text after a delimiter.
TEXTSPLIT|text, col_delimiter, [row_delimiter]|Splits text into cells (spills).`,
  'Date and time': `
TODAY||Today's date.
NOW||The date and time now.
DATE|year, month, day|Builds a date.
DATEVALUE|text|A date written as text, as a date number (accepts dd/mm/yyyy).
YEAR|date|The year.
MONTH|date|The month (1–12).
DAY|date|The day of the month.
WEEKDAY|date, [type]|Day of the week; 1 = Sunday unless type is 2.
WEEKNUM|date, [type]|Week of the year.
ISOWEEKNUM|date|ISO week number.
HOUR|time|The hour (0–23).
MINUTE|time|The minute.
SECOND|time|The second.
TIME|hour, minute, second|Builds a time.
TIMEVALUE|text|A time as a fraction of a day.
DAYS|end, start|Days between two dates.
DAYS360|start, end|Days between dates on a 360-day year.
DATEDIF|start, end, unit|Difference in "Y", "M" or "D".
EDATE|date, months|The same day some months later.
EOMONTH|date, months|The last day of a month.
NETWORKDAYS|start, end|Working days (Monday–Friday) between dates.
NETWORKDAYS.INTL|start, end|Working days between dates (weekend Saturday–Sunday).
WORKDAY|start, days, [holidays]|The date some working days later.
YEARFRAC|start, end, [basis]|Fraction of a year between dates.`,
  Lookup: `
VLOOKUP|value, table, column, [approximate]|Finds a value in the first column and returns another column. Use FALSE for an exact match; without it Excel (and SheetEase) assume the first column is sorted and find the closest smaller match.
HLOOKUP|value, table, row, [approximate]|Finds a value in the first row and returns another row. Without FALSE it assumes the first row is sorted and finds the closest smaller match, as Excel does.
XLOOKUP|value, lookup_range, return_range, [if_not_found]|Finds a value and returns the matching item.
LOOKUP|value, lookup_range, [result_range]|Finds the last value not above the one you give, in a sorted list.
MATCH|value, range, [type]|Position of a value in a list. Type 0 is an exact match (wildcards allowed); the default 1 assumes an ascending list and finds the closest smaller value; -1 assumes a descending list.
XMATCH|value, range|Position of a value in a list.
INDEX|range, row, [column]|The value at a row and column of a range.
ROW|[reference]|The row number. =ROW()-1 numbers records 1, 2, 3 and renumbers them when rows move.
COLUMN|reference|The column number of a cell, with A as 1.
ROWS|range|Number of rows.
COLUMNS|range|Number of columns.
TRANSPOSE|range|Turns rows into columns (spills).`,
  'Dynamic arrays': `
FILTER|range, include, [if_empty]|The rows that meet a condition (spills).
SORT|range, [column], [order]|Sorted copy of a range; -1 for descending (spills).
SORTBY|range, by_range, [order]|Sorts a range by another range (spills).
UNIQUE|range, [by_col], [exactly_once]|Distinct values (spills).
SEQUENCE|rows, [columns], [start], [step]|A list of numbers (spills).
TAKE|range, rows|The first (or, negative, last) rows.
DROP|range, rows|Everything except the first (or last) rows.`,
  Financial: `
PMT|rate, periods, present_value, [future_value], [type]|Loan or EMI payment per period.
IPMT|rate, period, periods, present_value, [fv], [type]|Interest part of one payment.
PPMT|rate, period, periods, present_value, [fv], [type]|Principal part of one payment.
CUMIPMT|rate, periods, pv, start, end, type|Interest paid between two periods.
CUMPRINC|rate, periods, pv, start, end, type|Principal paid between two periods.
FV|rate, periods, payment, [pv], [type]|Future value of regular payments.
PV|rate, periods, payment, [fv], [type]|Present value of regular payments.
NPV|rate, value1, [value2], …|Net present value of future cash flows.
XNPV|rate, values, dates|Net present value for cash flows on given dates.
IRR|values, [guess]|Internal rate of return.
XIRR|values, dates, [guess]|Internal rate of return for cash flows on given dates.
RATE|periods, payment, pv, [fv], [type], [guess]|Interest rate per period.
NPER|rate, payment, pv, [fv], [type]|Number of payment periods.
SLN|cost, salvage, life|Straight-line depreciation per period.
DDB|cost, salvage, life, period, [factor]|Double-declining balance depreciation.
EFFECT|nominal_rate, periods_per_year|Effective annual interest rate.
NOMINAL|effective_rate, periods_per_year|Nominal annual interest rate.`,
}

export const FUNCTION_INFO: Record<string, FunctionInfo> = {}
for (const [category, block] of Object.entries(TABLE) as [FunctionCategory, string][]) {
  for (const line of block.trim().split('\n')) {
    const [name, args, description] = line.split('|')
    FUNCTION_INFO[name] = { name, category, syntax: `${name}(${args})`, description }
  }
}

/** Functions whose name starts with what was typed, best first. */
export function suggestFunctions(prefix: string, limit = 8): FunctionInfo[] {
  const p = prefix.toUpperCase()
  if (!p) return []
  const all = Object.values(FUNCTION_INFO)
  const starts = all.filter((f) => f.name.startsWith(p))
  const contains = all.filter((f) => !f.name.startsWith(p) && f.name.includes(p))
  return [...starts.sort((a, b) => a.name.length - b.name.length || a.name.localeCompare(b.name)), ...contains].slice(0, limit)
}

/** Plain-language help for a formula error value. */
export const ERROR_HELP: Record<string, string> = {
  '#DIV/0!': 'Something is divided by zero or by an empty cell. Check the bottom number, or wrap it in IFERROR(…, 0).',
  '#REF!': 'The formula points at a cell, column or sheet that doesn’t exist. Check the reference and the sheet name.',
  '#NAME?': 'A function or named range isn’t recognised. Check the spelling, or define the name in Formulas → Named ranges.',
  '#VALUE!': 'A value has the wrong type, such as text where a number is needed. Check the cells the formula uses.',
  '#CIRC!': 'The formula depends on its own result (a circular reference). Make it point at other cells.',
  '#N/A': 'A lookup didn’t find the value. Check spelling and spaces, or use IFNA(…, "Not found").',
  '#NUM!': 'A number is out of range for this function, or the calculation didn’t settle (IRR, RATE). Check the inputs.',
  '#CALC!': 'The calculation produced nothing, e.g. FILTER found no rows. Add the third “if empty” argument.',
  '#SPILL!': 'This formula returns several values but the cells below or to the right aren’t empty, or there aren’t enough rows. Clear them or add records.',
}
