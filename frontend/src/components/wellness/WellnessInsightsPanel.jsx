import { useState } from "react";
import { Button } from "../Button.jsx";
import { LoadState, SkeletonText } from "../ui/LoadState.jsx";
import { VisitTime } from "../ui/VisitTime.jsx";
import { useToast } from "../../context/ToastContext.jsx";
import { useAsync } from "../../hooks/useAsync.js";
import { getErrorMessage } from "../../lib/format.js";
import { wellnessInsightService } from "../../services/wellnessInsightService.js";
import { PremiumBlockGate } from "./PremiumBlockGate.jsx";
import { isPremiumRequired } from "./reportLabels.js";

/**
 * The AI wellness report summarizing a parent's recent visit reports: collapsed by
 * default, with the health disclaimer and a generation action.
 * A Premium block: shows one inline gate when the plan does
 * not include it, decided by the server's answer when the plan is not known.
 *
 * @param {{profileId: string, gated?: boolean}} props - Authorized elderly profile ID, and whether the plan is already known not to include the summary (skips the request).
 * @returns {import("react").ReactElement} Summary disclosure, or its gate.
 * @sideEffects Loads the saved summary; may request a new one from the backend (which may contact an AI model).
 */
export function WellnessInsightsPanel({ profileId, gated = false }) {
  const { showToast } = useToast();
  const [isOpen, setIsOpen] = useState(false);
  const [generatingInsight, setGeneratingInsight] = useState(false);
  const [insightError, setInsightError] = useState("");
  const saved = useAsync(
    () => wellnessInsightService.getLatestInsight(profileId).then((data) => data.insight),
    [profileId],
    { enabled: !gated, isEmpty: () => false },
  );
  const insight = saved.data;
  const [gatedByServer, setGatedByServer] = useState(false);
  const isGated = gated || gatedByServer || (saved.status === "error" && isPremiumRequired(saved.error));

  /** Requests a new or reused summary. @returns {Promise<void>} @sideEffects Calls generation API and updates state. */
  async function generate() {
    setGeneratingInsight(true);
    setInsightError("");
    try {
      const data = await wellnessInsightService.generateInsight(profileId);
      saved.setData(data.insight);
      if (data.generatedBy === "fallback") {
        showToast("The AI model was unavailable, so a simpler rule-based summary was written.", "info");
      } else if (data.reused) {
        showToast("The summary is already up to date.", "success");
      } else {
        showToast("Summary refreshed.", "success");
      }
    } catch (error) {
      if (isPremiumRequired(error)) {
        setGatedByServer(true);
      } else {
        setInsightError(getErrorMessage(error));
      }
    } finally {
      setGeneratingInsight(false);
    }
  }

  if (isGated) {
    return (
      <section className="panel" aria-labelledby="health-summary-heading">
        <h2 className="block__title" id="health-summary-heading">AI wellness report</h2>
        <PremiumBlockGate>Generate an AI wellness report from recent caregiver reports with the Family plan.</PremiumBlockGate>
      </section>
    );
  }

  return (
    <details
      className="panel health-summary"
      open={isOpen}
      onToggle={(event) => setIsOpen(event.currentTarget.open)}
    >
      <summary className="health-summary__summary">
        <span className="health-summary__label">
          {insight ? "AI wellness report" : "Generate an AI wellness report"}
          <span className="health-summary__hint">AI-powered insights from recent caregiver reports</span>
        </span>
      </summary>
      <div className="health-summary__content">
        <LoadState
          status={saved.status}
          error={saved.error}
          onRetry={saved.reload}
          loadingLabel="Loading the saved summary"
          errorTitle="The summary did not load"
          skeleton={<SkeletonText lines={4} />}
        >
          {() => (
            <>
              {insight ? (
                <div className="health-summary__text" aria-busy={generatingInsight || undefined}>
                  <p className="health-summary__meta">
                    Covers visits from <VisitTime kind="date" value={insight.periodStart} weekday={false} /> to{" "}
                    <VisitTime kind="date" value={insight.periodEnd} weekday={false} />.{" "}
                    {insight.generatedBy === "fallback" ? "Written by fixed rules" : "Written by an AI model"} on{" "}
                    <VisitTime value={insight.generatedAt} part="date" weekday={false} />.
                  </p>
                  <p>{insight.summary}</p>
                  {insight.highlights?.length > 0 && (
                    <>
                      <h3 className="health-summary__heading">Highlights</h3>
                      <ul className="health-summary__points">
                        {insight.highlights.map((highlight) => <li key={highlight}>{highlight}</li>)}
                      </ul>
                    </>
                  )}
                  {insight.recommendedFollowUp && (
                    <>
                      <h3 className="health-summary__heading">Suggested follow-up</h3>
                      <p>{insight.recommendedFollowUp}</p>
                    </>
                  )}
                </div>
              ) : (
                <p className="health-summary__meta">No summary has been written yet.</p>
              )}
              {insightError && <div className="alert alert--error" role="alert">{insightError}</div>}
              <p className="health-summary__disclaimer">
                This limited summary is not medical advice or a diagnosis. Contact a qualified healthcare professional for health concerns.
              </p>
              <div className="cluster">
                <Button variant="secondary" isLoading={generatingInsight} onClick={generate}>
                  {insight ? "Regenerate AI report" : "Generate AI report"}
                </Button>
                {generatingInsight && <span className="field__hint" role="status">This can take up to a minute.</span>}
              </div>
            </>
          )}
        </LoadState>
      </div>
    </details>
  );
}
