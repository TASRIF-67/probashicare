import { useId, useLayoutEffect, useRef, useState } from "react";
import { formatCalendarDate, toDate } from "../../lib/careTime.js";

const PLOT_HEIGHT = 176;
const MARGIN = { top: 28, bottom: 30, left: 44 };
const RIGHT_WITH_LABELS = 80;
const RIGHT_PLAIN = 28;
const MIN_TICK_SPACING = 68;

/**
 * Picks a round step for about four intervals across a range.
 * @param {number} span - Data range (maximum minus minimum).
 * @returns {number} 1, 2, 2.5 or 5 times a power of ten.
 */
function niceStep(span) {
  const raw = span > 0 ? span / 4 : 1;
  const power = 10 ** Math.floor(Math.log10(raw));

  for (const factor of [1, 2, 2.5, 5, 10]) {
    if (factor * power >= raw) {
      return factor * power;
    }
  }

  return 10 * power;
}

/**
 * Builds the y scale: round bounds that contain every value, and its ticks.
 * @param {number[]} values - Every plotted value.
 * @returns {{minimum: number, maximum: number, ticks: number[], decimals: number}} Scale.
 */
function buildScale(values) {
  const lowest = Math.min(...values);
  const highest = Math.max(...values);
  const step = niceStep(highest - lowest);
  let minimum = Math.floor(lowest / step) * step;
  let maximum = Math.ceil(highest / step) * step;

  if (minimum === maximum) {
    minimum -= step;
    maximum += step;
  }

  const ticks = [];

  for (let tick = minimum; tick <= maximum + step / 1000; tick += step) {
    ticks.push(Number(tick.toFixed(4)));
  }

  return { minimum, maximum, ticks, decimals: Number.isInteger(step) ? 0 : step * 10 === Math.round(step * 10) ? 1 : 2 };
}

/** @param {number} value @returns {string} A reading as recorded, without trailing zeros. */
function formatValue(value) {
  return String(Number(value));
}

/**
 * Tracks the pixel width of an element so the chart is drawn at true size
 * (text in a stretched SVG would distort).
 * @param {boolean} isRendered - Whether the element is currently in the tree.
 * @returns {[import("react").RefObject<HTMLDivElement>, number]} Ref to attach and the current width.
 * @sideEffects Observes the element's size.
 */
function useElementWidth(isRendered) {
  const reference = useRef(null);
  const [width, setWidth] = useState(0);

  useLayoutEffect(() => {
    const element = reference.current;

    if (!element) {
      return undefined;
    }

    setWidth(element.clientWidth);

    if (typeof ResizeObserver === "undefined") {
      return undefined;
    }

    const observer = new ResizeObserver((entries) => {
      setWidth(Math.round(entries[0].contentRect.width));
    });
    observer.observe(element);

    return () => observer.disconnect();
  }, [isRendered]);

  return [reference, width];
}

/**
 * A small trend chart for one kind of reading, drawn in SVG with no chart
 * library: y-axis with the unit, date ticks, the latest reading called out,
 * and the same data as a table on request.
 *
 *   <VitalsTrendChart
 *     title="Blood pressure" unit="mmHg" points={points}
 *     series={[{ key: "systolic", label: "Systolic" }, { key: "diastolic", label: "Diastolic" }]}
 *   />
 *
 * Drawn in the accent colour inside its own panel. Two series are told apart
 * by line style and a label at the line's end (the first solid, the second
 * dashed) — never by colour alone; a single series sits on a soft area fill;
 * the latest reading is the emphasised point. Dates are calendar dates of the
 * visit. Fewer than two readings show the reading, not a line.
 *
 * @param {{title: string, unit: string, points: object[], series: {key: string, label: string}[], getDetail?: (point: object) => string, detailLabel?: string}} props - Heading, unit exactly as it should read ("mmHg", "mg/dL", "kg"), chronological points (`visitDate` plus one number per series key), the one or two series to draw, and an optional per-reading note (e.g. "fasting") with its table heading.
 * @returns {import("react").ReactElement} Chart section.
 * @sideEffects None beyond local hover and table-toggle state.
 */
export function VitalsTrendChart({ title, unit, points, series, getDetail, detailLabel = "Note" }) {
  const baseId = useId();
  const [isTableOpen, setIsTableOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(null);

  const rows = points
    .filter((point) => toDate(point.visitDate) && series.every((entry) => Number.isFinite(point[entry.key])))
    .map((point) => ({ point, time: toDate(point.visitDate).getTime(), values: series.map((entry) => point[entry.key]) }));
  const latest = rows[rows.length - 1] || null;
  const shown = activeIndex !== null && rows[activeIndex] ? rows[activeIndex] : latest;
  const hasLine = rows.length >= 2;
  const [plotReference, width] = useElementWidth(hasLine);
  const readingsWord = title.toLowerCase();

  let plot = null;

  if (hasLine && width > 0) {
    const right = series.length > 1 ? RIGHT_WITH_LABELS : RIGHT_PLAIN;
    const innerWidth = Math.max(width - MARGIN.left - right, 40);
    const innerHeight = PLOT_HEIGHT - MARGIN.top - MARGIN.bottom;
    const scale = buildScale(rows.flatMap((row) => row.values));
    const firstTime = rows[0].time;
    const timeSpan = latest.time - firstTime;
    const xOf = (time) => MARGIN.left + (timeSpan > 0 ? ((time - firstTime) / timeSpan) * innerWidth : innerWidth / 2);
    const yOf = (value) => MARGIN.top + (1 - (value - scale.minimum) / (scale.maximum - scale.minimum)) * innerHeight;
    // Date ticks: always the first and last reading, and any reading between
    // that sits far enough from its neighbours for its label not to collide.
    const lastIndex = rows.length - 1;
    const tickIndexes = [0];

    for (let index = 1; index < lastIndex; index += 1) {
      const x = xOf(rows[index].time);
      const previousX = xOf(rows[tickIndexes[tickIndexes.length - 1]].time);

      if (x - previousX >= MIN_TICK_SPACING && xOf(latest.time) - x >= MIN_TICK_SPACING) {
        tickIndexes.push(index);
      }
    }

    if (xOf(latest.time) - xOf(rows[0].time) >= MIN_TICK_SPACING) {
      tickIndexes.push(lastIndex);
    }

    // End-of-line labels, nudged apart so two close lines never overlap them.
    const endLabels = series.map((entry, index) => ({ label: entry.label, y: yOf(latest.values[index]) }));

    if (endLabels.length === 2 && Math.abs(endLabels[0].y - endLabels[1].y) < 18) {
      const middle = (endLabels[0].y + endLabels[1].y) / 2;
      const upper = endLabels[0].y <= endLabels[1].y ? 0 : 1;
      endLabels[upper].y = middle - 9;
      endLabels[1 - upper].y = middle + 9;
    }

    plot = { right, innerWidth, innerHeight, scale, xOf, yOf, tickIndexes, endLabels };
  }

  /**
   * Finds the reading nearest the pointer.
   * @param {import("react").PointerEvent<SVGSVGElement>} event - Pointer event on the plot.
   * @returns {void}
   * @sideEffects Updates the highlighted reading.
   */
  function handlePointer(event) {
    if (!plot) {
      return;
    }

    const bounds = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - bounds.left;
    let nearest = 0;

    rows.forEach((row, index) => {
      if (Math.abs(plot.xOf(row.time) - x) < Math.abs(plot.xOf(rows[nearest].time) - x)) {
        nearest = index;
      }
    });

    setActiveIndex(nearest);
  }

  const description = latest
    ? `${title}: ${rows.length} ${rows.length === 1 ? "reading" : "readings"} from ${formatCalendarDate(rows[0].point.visitDate, { weekday: false })} to ${formatCalendarDate(latest.point.visitDate, { weekday: false })}. Latest ${latest.values.map(formatValue).join("/")} ${unit}.`
    : "";

  return (
    <section className="panel vitals-chart" aria-labelledby={`${baseId}-title`}>
      <div className="vitals-chart__head">
        <h3 className="vitals-chart__title" id={`${baseId}-title`}>{title}</h3>
        {rows.length > 0 && (
          <button
            type="button"
            className="vitals-chart__toggle"
            aria-expanded={isTableOpen}
            aria-controls={`${baseId}-table`}
            onClick={() => setIsTableOpen((current) => !current)}
          >
            {isTableOpen ? "Hide table" : "View as table"}
          </button>
        )}
      </div>

      {!latest && <p className="vitals-chart__empty">No {readingsWord} readings in the last 30 days.</p>}

      {latest && (
        <>
          <p className="vitals-chart__readout">
            <span className="figure">
              {shown.values.map(formatValue).join("/")} <span className="figure__unit">{unit}</span>
            </span>
            <span className="vitals-chart__when">
              {shown === latest ? "Latest · " : ""}
              {formatCalendarDate(shown.point.visitDate)}
              {getDetail && getDetail(shown.point) ? ` · ${getDetail(shown.point)}` : ""}
            </span>
          </p>

          {hasLine ? (
            <>
              <div className="vitals-chart__plot" ref={plotReference}>
                {plot && (
                  <svg
                    className="vitals-chart__svg"
                    width={width}
                    height={PLOT_HEIGHT}
                    viewBox={`0 0 ${width} ${PLOT_HEIGHT}`}
                    role="img"
                    aria-label={description}
                    onPointerMove={handlePointer}
                    onPointerDown={handlePointer}
                    onPointerLeave={() => setActiveIndex(null)}
                  >
                    <text className="vitals-chart__axis-unit" x={0} y={12}>{unit}</text>
                    {plot.scale.ticks.map((tick) => (
                      <g key={tick} aria-hidden="true">
                        <line
                          className="vitals-chart__grid"
                          x1={MARGIN.left}
                          x2={MARGIN.left + plot.innerWidth}
                          y1={plot.yOf(tick)}
                          y2={plot.yOf(tick)}
                        />
                        <text className="vitals-chart__tick" x={MARGIN.left - 8} y={plot.yOf(tick)} textAnchor="end" dominantBaseline="middle">
                          {tick.toFixed(plot.scale.decimals)}
                        </text>
                      </g>
                    ))}
                    {plot.tickIndexes.map((rowIndex) => (
                      <text
                        className="vitals-chart__tick"
                        key={rowIndex}
                        x={plot.xOf(rows[rowIndex].time)}
                        y={PLOT_HEIGHT - 8}
                        textAnchor={rowIndex === 0 ? "start" : rowIndex === rows.length - 1 && series.length === 1 ? "end" : "middle"}
                        dx={rowIndex === 0 ? -4 : rowIndex === rows.length - 1 && series.length === 1 ? 8 : 0}
                        aria-hidden="true"
                      >
                        {formatCalendarDate(rows[rowIndex].point.visitDate, { weekday: false })}
                      </text>
                    ))}
                    {shown !== latest && (
                      <line
                        className="vitals-chart__rule"
                        x1={plot.xOf(shown.time)}
                        x2={plot.xOf(shown.time)}
                        y1={MARGIN.top}
                        y2={MARGIN.top + plot.innerHeight}
                        aria-hidden="true"
                      />
                    )}
                    {series.length === 1 && (
                      <polygon
                        className="vitals-chart__area"
                        points={[
                          `${plot.xOf(rows[0].time).toFixed(1)},${(MARGIN.top + plot.innerHeight).toFixed(1)}`,
                          ...rows.map((row) => `${plot.xOf(row.time).toFixed(1)},${plot.yOf(row.values[0]).toFixed(1)}`),
                          `${plot.xOf(latest.time).toFixed(1)},${(MARGIN.top + plot.innerHeight).toFixed(1)}`,
                        ].join(" ")}
                        aria-hidden="true"
                      />
                    )}
                    {series.map((entry, seriesIndex) => (
                      <g key={entry.key} aria-hidden="true">
                        <polyline
                          className={seriesIndex === 0 ? "vitals-chart__line" : "vitals-chart__line vitals-chart__line--second"}
                          points={rows.map((row) => `${plot.xOf(row.time).toFixed(1)},${plot.yOf(row.values[seriesIndex]).toFixed(1)}`).join(" ")}
                        />
                        {rows.map((row, rowIndex) => (
                          <circle
                            className={[
                              "vitals-chart__dot",
                              seriesIndex > 0 ? "vitals-chart__dot--second" : "",
                              row === latest ? "vitals-chart__dot--latest" : "",
                            ].filter(Boolean).join(" ")}
                            key={row.time + "-" + rowIndex}
                            cx={plot.xOf(row.time)}
                            cy={plot.yOf(row.values[seriesIndex])}
                            r={row === shown || row === latest ? 5 : 3.5}
                          />
                        ))}
                        {series.length > 1 && (
                          <text
                            className="vitals-chart__end-label"
                            x={MARGIN.left + plot.innerWidth + 10}
                            y={plot.endLabels[seriesIndex].y}
                            dominantBaseline="middle"
                          >
                            {entry.label}
                          </text>
                        )}
                      </g>
                    ))}
                  </svg>
                )}
              </div>
              {series.length > 1 && (
                <ul className="vitals-chart__legend" aria-label="Lines">
                  {series.map((entry, seriesIndex) => (
                    <li key={entry.key}>
                      <span
                        className={seriesIndex === 0 ? "vitals-chart__swatch" : "vitals-chart__swatch vitals-chart__swatch--second"}
                        aria-hidden="true"
                      />
                      {entry.label} ({seriesIndex === 0 ? "solid line" : "dashed line"})
                    </li>
                  ))}
                </ul>
              )}
              <p className="vitals-chart__range">
                {series
                  .map((entry, seriesIndex) => {
                    const values = rows.map((row) => row.values[seriesIndex]);
                    const prefix = series.length > 1 ? `${entry.label} ` : "Range ";
                    return `${prefix}${formatValue(Math.min(...values))}–${formatValue(Math.max(...values))}`;
                  })
                  .join(" · ")}
                {` ${unit} over ${rows.length} readings`}
              </p>
            </>
          ) : (
            <p className="vitals-chart__empty">One reading so far. A trend line appears after the next one.</p>
          )}

          <div className="vitals-chart__table" id={`${baseId}-table`} hidden={!isTableOpen}>
            {isTableOpen && (
              <div className="table-wrap">
                <table className="table table--compact">
                  <caption className="sr-only">{title} readings, newest first</caption>
                  <thead>
                    <tr>
                      <th scope="col">Visit</th>
                      {series.map((entry) => (
                        <th scope="col" className="table__num" key={entry.key}>
                          {series.length > 1 ? `${entry.label} (${unit})` : unit}
                        </th>
                      ))}
                      {getDetail && <th scope="col">{detailLabel}</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {[...rows].reverse().map((row, rowIndex) => (
                      <tr key={row.time + "-" + rowIndex}>
                        <th scope="row">{formatCalendarDate(row.point.visitDate)}</th>
                        {row.values.map((value, valueIndex) => (
                          <td className="table__num" key={series[valueIndex].key}>{formatValue(value)}</td>
                        ))}
                        {getDetail && <td>{getDetail(row.point) || "—"}</td>}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}
