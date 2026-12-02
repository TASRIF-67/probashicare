import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Button } from "../../components/Button.jsx";
import { CalendarIcon, CheckIcon, ClockIcon, InfoIcon, MoneyIcon, PlusIcon, RefreshIcon } from "../../components/Icons.jsx";
import { Modal } from "../../components/Modal.jsx";
import { Pagination } from "../../components/Pagination.jsx";
import { ChoiceChips } from "../../components/ui/ChoiceChips.jsx";
import { ConfirmDialog } from "../../components/ui/ConfirmDialog.jsx";
import { LoadState, SkeletonRows } from "../../components/ui/LoadState.jsx";
import { Money } from "../../components/ui/Money.jsx";
import { PageHeader } from "../../components/ui/PageHeader.jsx";
import { StatusTag } from "../../components/ui/StatusTag.jsx";
import {
  CurrentSubscriptionCard,
  formatBillingDateTime,
  planTitle,
} from "../../components/subscription/CurrentSubscriptionCard.jsx";
import { useToast } from "../../context/ToastContext.jsx";
import { useSubscription } from "../../context/SubscriptionContext.jsx";
import { formatMoney, humanize } from "../../lib/format.js";
import { normalizeApiError } from "../../services/api.js";
import { subscriptionService } from "../../services/subscriptionService.js";

const PAYMENT_METHODS = [
  { value: "test_card", label: "Test card" },
  { value: "test_mobile_banking", label: "Test mobile banking" },
  { value: "test_wallet", label: "Test wallet" },
];
const PAYMENTS_PER_PAGE = 10;
const TRIAL_DAYS = 7;
const SANDBOX_LEAD = "Payments are simulated in this prototype.";
const SANDBOX_NOTE = "No real money is taken, and the prices are sample values.";
// The 24-hour pass is no longer sold (owner decision); past payments for it still show in the history.
const RETIRED_PLAN_CODES = ["day_pass"];

/*
 * What is free and what the Family plan adds: copy deck §2, identical to the
 * home page. Figures are worked out from the plan data where they appear.
 */
const FREE_ITEMS = [
  "Add your parents and their health details",
  "Browse reviewed caregivers, their rates and reviews",
  "Everything about care you have already booked: each visit report in full, care tasks, essentials, doctor visits and notifications",
  "Rate a finished visit, or send a private complaint",
];
const PLAN_ITEMS = [
  "Book a caregiver: one visit, a weekly schedule for up to 12 weeks, or long-term care for up to a year",
  "Charts of blood pressure, blood sugar and weight over time",
  "Early alerts when reports repeat a pattern: high readings, missed medicine, low mood",
  "An automated summary of recent visit reports",
];

/*
 * The terms (copy deck §3), as the questions a family asks. Each answer is the
 * deck's sentence, unchanged.
 */
const PLAN_QUESTIONS = [
  {
    icon: ClockIcon,
    question: "How does the free trial work?",
    answer: "Try the Family plan free for 7 days, once per family account. It starts when you press Start. No payment details are asked for, and nothing is charged when it ends.",
  },
  {
    icon: RefreshIcon,
    question: "Will I be charged again?",
    answer: "One payment for a fixed period. Nothing renews or is charged by itself, so there is nothing to cancel. Buy again at any time and the new period starts when the current one ends.",
  },
  {
    icon: CalendarIcon,
    question: "What happens when the plan ends?",
    answer: "Nothing is deleted. Visits already booked carry on and their reports keep arriving. New bookings, charts, alerts and summaries pause until you buy again.",
  },
  {
    icon: MoneyIcon,
    question: "What do I pay the caregiver?",
    answer: "The caregiver's fee is set by the caregiver, shown before you book, and paid to them directly. ProbashiCare does not collect it.",
  },
];

/**
 * The yearly plan's saving against twelve monthly payments.
 * @param {object[]} plans - Plans on offer.
 * @returns {{perMonth: number, saving: number, percent: number}|null} Figures, or null without both plans.
 * @sideEffects None.
 */
function yearlyFigures(plans) {
  const monthly = plans.find((plan) => plan.code === "monthly");
  const yearly = plans.find((plan) => plan.code === "yearly");

  if (!monthly || !yearly) {
    return null;
  }

  const saving = monthly.price * 12 - yearly.price;

  return {
    perMonth: Math.round(yearly.price / 12),
    saving,
    percent: Math.round((saving / (monthly.price * 12)) * 100),
  };
}

/**
 * The lines on a plan card (copy deck §1).
 * @param {object} plan - The plan.
 * @param {object[]} plans - Every plan on offer.
 * @returns {{pitch: string, perMonth: string, tag: string}} One line, the per-month line and an optional tag.
 * @sideEffects None.
 */
function planCopy(plan, plans) {
  if (plan.code === "yearly") {
    const figures = yearlyFigures(plans);

    return {
      pitch: "The same plan for a whole year.",
      perMonth: figures
        ? `${formatMoney(figures.perMonth)} a month · saves ${formatMoney(figures.saving)} (${figures.percent}%)`
        : "",
      tag: figures && figures.percent > 0 ? `Saves ${figures.percent}%` : "",
    };
  }

  if (plan.code === "monthly") {
    return { pitch: "Pay for one month at a time.", perMonth: `${formatMoney(plan.price)} a month`, tag: "" };
  }

  return { pitch: plan.description || "", perMonth: "", tag: "" };
}

/**
 * Formats the access period stored with a subscription plan.
 * @param {{durationValue: number, durationType: string}} plan - Backend-controlled plan duration.
 * @returns {string} Human-readable access period.
 * @sideEffects None.
 */
function formatPlanDuration(plan) {
  if (plan.durationType === "hours" && plan.durationValue === 24) {
    return "24 hours";
  }

  if (plan.durationValue === 1) {
    if (plan.durationType === "months") {
      return "1 month";
    }

    if (plan.durationType === "years") {
      return "1 year";
    }
  }

  return `${plan.durationValue} ${plan.durationType}`;
}

/**
 * Replaces the address without reloading; a refusal by the browser (some
 * embedded or sandboxed contexts) must not take the page down.
 * @param {string} path - Path to show in the address bar.
 * @returns {void}
 * @sideEffects Rewrites the current history entry, keeping its state.
 */
function replaceAddress(path) {
  try {
    window.history.replaceState(window.history.state, "", path);
  } catch {
    // The address keeps its query string; the return is still handled once.
  }
}

/**
 * Renders Family trial, plans, prototype checkout, access, and payment history.
 * @returns {import("react").ReactElement} Authenticated subscription page.
 * @sideEffects Loads and mutates subscription/payment data through the API.
 */
export function FamilySubscriptionPage() {
  const [state, setState] = useState({
    loading: true,
    loaded: false,
    refreshing: false,
    plans: [],
    paymentOptions: null,
    subscription: null,
    access: null,
    reminder: null,
    payments: [],
    paymentPagination: null,
    error: "",
  });
  const [checkout, setCheckout] = useState(null);
  const [paymentMethod, setPaymentMethod] = useState("test_card");
  const [paymentPage, setPaymentPage] = useState(1);
  const [busy, setBusy] = useState("");
  const [trialEndsAt, setTrialEndsAt] = useState(null);
  const [trialError, setTrialError] = useState("");
  const [stripePending, setStripePending] = useState(false);
  const settledPaymentIds = useRef(new Set());
  const stripeReturnHandled = useRef(false);
  const { showToast } = useToast();
  const { refreshSubscription } = useSubscription();
  const location = useLocation();
  const navigate = useNavigate();
  const requestedReturn = location.state?.returnTo;
  const returnTo = typeof requestedReturn === "string" && requestedReturn.startsWith("/") ? requestedReturn : "";
  const reminderDismissalHasEnded =
    state.reminder?.dismissedUntil &&
    new Date(state.reminder.dismissedUntil).getTime() <= Date.now();
  const shouldShowReminder =
    state.reminder &&
    (!state.reminder.dismissedUntil || reminderDismissalHasEnded);

  /**
   * Reloads plans, access, reminder, and payment history.
   * @returns {Promise<void>}
   * @sideEffects Calls three subscription APIs and updates page state.
   */
  const loadPage = useCallback(async () => {
    setState((current) => ({ ...current, refreshing: current.loaded }));

    try {
      const results = await Promise.all([
        subscriptionService.listPlans(),
        refreshSubscription(),
        subscriptionService.listPayments({ page: paymentPage, limit: PAYMENTS_PER_PAGE }),
      ]);

      if (!results[1]) {
        // The shared check answers null when it could not reach the server.
        const failure = new Error("Your plan could not be checked. Nothing has changed; try again in a moment.");
        failure.isPlanCheck = true;
        throw failure;
      }

      setState({
        loading: false,
        loaded: true,
        refreshing: false,
        plans: results[0].plans,
        paymentOptions: results[0].paymentOptions,
        subscription: results[1].subscription,
        access: results[1].access,
        reminder: results[1].reminder,
        payments: results[2].payments,
        paymentPagination: results[2].pagination,
        error: "",
      });
    } catch (error) {
      setState((current) => ({
        ...current,
        loading: false,
        refreshing: false,
        error: error?.isPlanCheck ? error.message : normalizeApiError(error).message,
      }));
    }
  }, [paymentPage, refreshSubscription]);

  useEffect(() => {
    loadPage();
  }, [loadPage]);

  useEffect(() => {
    if (stripeReturnHandled.current) {
      return;
    }

    const parameters = new URLSearchParams(window.location.search);
    const stripeResult = parameters.get("stripe");
    const sessionId = parameters.get("session_id");
    const paymentId = parameters.get("payment_id");

    if (!stripeResult) {
      return;
    }

    stripeReturnHandled.current = true;

    /**
     * Reconciles the browser return with caller-owned backend payment state.
     * @returns {Promise<void>}
     * @sideEffects Calls the API, refreshes subscription data, and cleans the URL.
     */
    async function handleStripeReturn() {
      try {
        if (stripeResult === "success" && sessionId) {
          let payment = null;

          // Webhook delivery can finish just after Stripe redirects the browser.
          // These short checks read only caller-owned local status and stop early.
          for (let attempt = 0; attempt < 6; attempt += 1) {
            payment =
              await subscriptionService.getStripeCheckoutStatus(sessionId);

            if (payment.status !== "pending") {
              break;
            }

            await new Promise((resolveDelay) => {
              window.setTimeout(resolveDelay, 1000);
            });
          }

          if (payment?.status === "completed") {
            showToast("The test payment went through. Your Family plan is on.", "success");
          } else if (payment?.status === "pending") {
            // Stays on the page until the family checks again: a toast alone
            // would leave someone who has just paid looking at "No plan".
            setStripePending(true);
          } else {
            showToast("The test payment did not complete. Your plan has not changed.", "info");
          }
        } else if (stripeResult === "cancelled" && paymentId) {
          await subscriptionService.cancelStripeCheckout(paymentId);
          showToast("The test checkout was cancelled. Your plan has not changed.", "info");
        }

        await loadPage();
      } catch (error) {
        showToast(normalizeApiError(error).message, "error");
      } finally {
        replaceAddress("/subscription");
      }
    }

    handleStripeReturn();
  }, [loadPage, showToast]);

  const pendingPaymentId = checkout?.payment?._id || "";

  useEffect(() => {
    /**
     * Cancels an unfinished transaction when navigation unmounts this checkout.
     * @returns {void}
     * @sideEffects Sends a best-effort cancellation request to the backend.
     */
    function cancelAbandonedCheckout() {
      if (
        pendingPaymentId &&
        !settledPaymentIds.current.has(pendingPaymentId)
      ) {
        subscriptionService.cancelPayment(pendingPaymentId).catch(() => {
          // Backend timeout cleanup handles interruptions where this request fails.
        });
      }
    }

    return cancelAbandonedCheckout;
  }, [pendingPaymentId]);

  /**
   * Opens the confirmation for the one-time trial, stating when it would end.
   * @returns {void}
   * @sideEffects Opens the confirmation dialog.
   */
  function askToStartTrial() {
    setTrialError("");
    setTrialEndsAt(new Date(Date.now() + TRIAL_DAYS * 24 * 60 * 60 * 1000));
  }

  /** Activates the one-time trial. @returns {Promise<void>} @sideEffects Calls API and refreshes page. */
  async function activateTrial() {
    setBusy("trial");
    setTrialError("");
    try {
      const result = await subscriptionService.activateTrial();
      const endsAt = result?.access?.expiresAt || result?.subscription?.currentPeriodEndsAt;
      showToast(
        endsAt
          ? "Your free trial is on until " + formatBillingDateTime(endsAt) + "."
          : "Your free trial is on.",
        "success",
      );
      setTrialEndsAt(null);
      await loadPage();
    } catch (error) {
      // For example the server's "A paid Premium plan is already active, so
      // the free trial cannot be started." — shown where the family asked.
      setTrialError(normalizeApiError(error).message);
      await loadPage();
    } finally {
      setBusy("");
    }
  }

  /**
   * Creates a real Stripe sandbox Session and opens its hosted payment page.
   * @returns {Promise<void>}
   * @sideEffects Calls the API and navigates the browser to Stripe Checkout.
   */
  async function beginStripeCheckout() {
    if (!checkout?.plan) {
      return;
    }

    setBusy("stripe-checkout");

    try {
      const result = await subscriptionService.createStripeCheckout(
        checkout.plan.code,
      );
      window.location.assign(result.checkoutUrl);
    } catch (error) {
      showToast(normalizeApiError(error).message, "error");
      setBusy("");
    }
  }

  /** Creates a pending checkout payment. @returns {Promise<void>} @sideEffects Calls API and updates modal. */
  async function beginCheckout() {
    if (!checkout?.plan) {
      return;
    }

    setBusy("create-payment");
    try {
      const payment = await subscriptionService.purchase({
        planCode: checkout.plan.code,
        paymentMethod,
      });
      setCheckout({ plan: checkout.plan, payment });
      await loadPage();
    } catch (error) {
      showToast(normalizeApiError(error).message, "error");
    } finally {
      setBusy("");
    }
  }

  /**
   * Completes, fails, or cancels the pending simulation.
   * @param {"success"|"failure"|"cancel"} action - Prototype result.
   * @returns {Promise<void>}
   * @sideEffects Calls payment API, closes modal, and refreshes state.
   */
  async function finishCheckout(action) {
    const paymentId = checkout?.payment?._id;

    if (!paymentId) {
      return;
    }

    setBusy(action);
    try {
      if (action === "success") {
        const paid = await subscriptionService.simulateSuccess(paymentId);
        const paidUntil = paid?.subscription?.currentPeriodEndsAt;
        showToast(
          paidUntil
            ? "The test payment went through. Your Family plan is on until " + formatBillingDateTime(paidUntil) + "."
            : "The test payment went through. Your Family plan is on.",
          "success",
          returnTo
            ? {
              action: {
                label: "Continue",
                onClick: () => navigate(returnTo),
              },
            }
            : undefined,
        );
      } else if (action === "failure") {
        await subscriptionService.simulateFailure(paymentId);
        showToast("The test payment failed. Your plan has not changed.", "info");
      } else {
        await subscriptionService.cancelPayment(paymentId);
      }
      settledPaymentIds.current.add(paymentId);
      setCheckout(null);
      await loadPage();
    } catch (error) {
      showToast(normalizeApiError(error).message, "error");
    } finally {
      setBusy("");
    }
  }

  /**
   * Closes checkout and cancels a pending payment before hiding the modal.
   * @returns {Promise<void>}
   * @sideEffects May call the cancellation API, refresh history, and close the modal.
   */
  async function closeCheckout() {
    if (busy) {
      return;
    }

    const paymentId = checkout?.payment?._id;

    if (!paymentId) {
      setCheckout(null);
      return;
    }

    setBusy("abandon");

    try {
      await subscriptionService.cancelPayment(paymentId);
      settledPaymentIds.current.add(paymentId);
      setCheckout(null);
      showToast("The unfinished payment was cancelled.", "info");
      await loadPage();
    } catch (error) {
      showToast(normalizeApiError(error).message, "error");
    } finally {
      setBusy("");
    }
  }

  /** Dismisses the current renewal reminder for one day. @returns {Promise<void>} @sideEffects Persists dismissal. */
  async function dismissReminder() {
    if (!state.reminder?._id) {
      return;
    }

    setBusy("reminder");

    try {
      await subscriptionService.dismissReminder(state.reminder._id, 24);
      setState((current) => ({ ...current, reminder: null }));
    } catch (error) {
      showToast(normalizeApiError(error).message, "error");
    } finally {
      setBusy("");
    }
  }

  /**
   * Loads the page again after a failed first load.
   * @returns {void}
   * @sideEffects Shows the loading state and calls the APIs.
   */
  function retryLoad() {
    setState((current) => ({ ...current, loading: true, error: "" }));
    loadPage();
  }

  /**
   * Checks again whether a payment that Stripe accepted has been applied.
   * @returns {Promise<void>}
   * @sideEffects Reloads the page data; clears the notice once Premium is active.
   */
  async function checkStripeAgain() {
    setBusy("stripe-check");
    await loadPage();
    setBusy("");
  }

  const stripeEnabled = Boolean(
    state.paymentOptions?.stripeEnabled,
  );
  const isPremium = Boolean(state.access?.isPremium);
  const currentPlanCode = isPremium && state.subscription?.status === "active"
    ? state.subscription?.planSnapshot?.code
    : "";
  const offeredPlans = state.plans.filter((plan) => plan.isActive !== false && !RETIRED_PLAN_CODES.includes(plan.code));
  const fromPerMonth = offeredPlans.length
    ? Math.min(...offeredPlans.map((plan) => (plan.code === "yearly" ? Math.round(plan.price / 12) : plan.price)))
    : 0;
  // The one-time trial is offered only to a family that has never used it and
  // has no Premium now: starting it would replace an active paid plan.
  const canStartTrial = state.loaded
    && !state.subscription?.trialUsed
    && !isPremium
    && state.subscription?.status !== "active";
  const pageStatus = state.loading ? "loading" : state.loaded ? "ready" : "error";
  const accessEndsAt = isPremium ? state.access?.expiresAt : null;

  /**
   * Opens the checkout for one plan.
   * @param {object} plan - Plan chosen by the family.
   * @returns {void}
   * @sideEffects Opens the checkout sheet.
   */
  function choosePlan(plan) {
    setCheckout({ plan, payment: null });
  }

  // One action per screen: while a plan is on, "Add a month" / "Add a year" on
  // the plan cards below is the way to buy more, so the status card has none.
  const currentAction = isPremium ? null : (
    <a className={canStartTrial ? "button button--secondary" : "button button--primary"} href="#plan-options">
      See plans
    </a>
  );

  return (
    <>
      <PageHeader
        title="Subscription"
        meta="Free account, or the Family plan to book care and follow the readings. One payment per period; nothing renews by itself."
        back={returnTo
          ? { to: returnTo, label: returnTo === "/caregivers" ? "Back to caregivers" : "Back" }
          : undefined}
      />

      <LoadState
        status={pageStatus}
        error={state.error}
        onRetry={retryLoad}
        errorTitle="Your subscription did not load"
        loadingLabel="Loading subscription"
        skeleton={<SkeletonRows count={4} />}
      >
        {() => (
          <div className="plan-page">
            {state.error && (
              <div className="alert alert--error" role="alert">
                <div>{state.error}</div>
                <Button type="button" variant="secondary" className="alert__action" onClick={loadPage}>
                  Try again
                </Button>
              </div>
            )}

            {stripePending && !isPremium && (
              <div className="alert alert--info plan-alert" role="status">
                <div>
                  <strong className="alert__title">Payment received</strong>
                  The Family plan is being switched on. This can take a minute.
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  className="alert__action"
                  isLoading={busy === "stripe-check"}
                  onClick={checkStripeAgain}
                >
                  Check again
                </Button>
              </div>
            )}

            {shouldShowReminder && (
              <div className="alert alert--warning plan-alert">
                <div>
                  <strong className="alert__title">{state.reminder.title}</strong>
                  {state.reminder.message}
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  className="alert__action"
                  isLoading={busy === "reminder"}
                  onClick={dismissReminder}
                >
                  Remind me later
                </Button>
              </div>
            )}

            <CurrentSubscriptionCard
              subscription={state.subscription}
              access={state.access}
              action={currentAction}
            />

            {canStartTrial && (
              <section className="panel plan-trial" aria-labelledby="plan-trial-title">
                <span className="icon-tile" aria-hidden="true">
                  <ClockIcon size={18} />
                </span>
                <div className="plan-trial__text">
                  <h2 className="plan-trial__title" id="plan-trial-title">Free trial for 7 days</h2>
                  <p className="plan-trial__body">
                    Everything in the Family plan for 7 days, once per family account. No payment
                    details; nothing is charged when it ends.
                  </p>
                </div>
                <div className="plan-trial__action">
                  <Button type="button" onClick={askToStartTrial}>
                    Start free trial
                  </Button>
                </div>
              </section>
            )}

            <section className="plan-section" aria-labelledby="plan-options">
              <div className="plan-section__heading">
                <h2 id="plan-options" className="plan-section__title">Choose how long</h2>
              </div>
              {offeredPlans.length ? (
                <ul className="plan-list">
                  {offeredPlans.map((plan) => {
                    const isCurrent = plan.code === currentPlanCode;
                    const copy = planCopy(plan, offeredPlans);
                    const isYearly = plan.code === "yearly";

                    return (
                      <li
                        className={isCurrent ? "panel plan-card plan-card--current" : "panel plan-card"}
                        key={plan._id}
                      >
                        <div className="plan-card__head">
                          <h3 className="plan-card__name">{planTitle(plan)}</h3>
                          {isCurrent
                            ? <StatusTag tone="done" label="Your current plan" />
                            : copy.tag && <StatusTag tone="success" label={copy.tag} icon="none" />}
                        </div>
                        <p className="plan-card__price">
                          <Money amount={plan.price} className="figure" />
                          <span className="figure__unit">for {formatPlanDuration(plan)}</span>
                        </p>
                        {copy.perMonth && <p className="plan-card__per-month">{copy.perMonth}</p>}
                        <p className="plan-card__what">{copy.pitch}</p>
                        <div className="plan-card__choose">
                          <Button type="button" variant="secondary" onClick={() => choosePlan(plan)}>
                            {accessEndsAt
                              ? isYearly ? "Add a year" : "Add a month"
                              : isYearly ? "Choose Yearly" : "Choose Monthly"}
                          </Button>
                          {accessEndsAt && <span className="plan-card__starts">Starts when your current period ends</span>}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="plan-section__meta">No plans are on offer at the moment.</p>
              )}
              <div className="plan-compare">
                <section className="panel plan-compare__side" aria-labelledby="plan-free-title">
                  <h3 className="plan-compare__title" id="plan-free-title">Free account, ৳0</h3>
                  <ul className="plan-compare__list">
                    {FREE_ITEMS.map((item) => (
                      <li key={item}>
                        <CheckIcon size={18} aria-hidden="true" className="plan-compare__icon" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </section>
                <section className="panel plan-compare__side" aria-labelledby="plan-adds-title">
                  <h3 className="plan-compare__title" id="plan-adds-title">
                    Family plan{fromPerMonth ? `, from ${formatMoney(fromPerMonth)} a month` : ""}
                  </h3>
                  <p className="plan-compare__lead">Everything in the free account, and:</p>
                  <ul className="plan-compare__list">
                    {PLAN_ITEMS.map((item) => (
                      <li key={item}>
                        <PlusIcon size={18} aria-hidden="true" className="plan-compare__icon" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="plan-compare__lead">One plan covers every parent on your family account.</p>
                </section>
              </div>
            </section>

            <section className="plan-section" aria-labelledby="plan-faq-title">
              <h2 className="plan-section__title" id="plan-faq-title">Good to know</h2>
              <ul className="plan-faq">
                {PLAN_QUESTIONS.map(({ icon: Icon, question, answer }) => (
                  <li className="plan-faq__item" key={question}>
                    <span className="icon-tile icon-tile--sm plan-faq__icon" aria-hidden="true">
                      <Icon size={16} />
                    </span>
                    <div className="plan-faq__text">
                      <h3 className="plan-faq__question">{question}</h3>
                      <p className="plan-faq__answer">{answer}</p>
                    </div>
                  </li>
                ))}
              </ul>
              <div className="alert alert--info">
                <InfoIcon size={18} aria-hidden="true" />
                <div>
                  <strong>{SANDBOX_LEAD}</strong> {SANDBOX_NOTE}
                  {!canStartTrial && !isPremium && state.subscription?.trialUsed
                    ? " Your free trial has already been used."
                    : ""}
                </div>
              </div>
            </section>

            <section className="plan-section" id="payment-history" aria-labelledby="payment-history-title">
              <div className="plan-section__heading">
                <h2 id="payment-history-title" className="plan-section__title">Payment history</h2>
              </div>
              {state.payments.length ? (
                <div className="table-wrap plan-table-wrap" aria-busy={state.refreshing || undefined}>
                  <table className="table table--stack">
                    <thead>
                      <tr>
                        <th scope="col">Plan</th>
                        <th scope="col">Date</th>
                        <th scope="col">Method</th>
                        <th scope="col">Reference</th>
                        <th scope="col">Status</th>
                        <th scope="col" className="table__num">Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {state.payments.map((payment) => (
                        <tr key={payment._id}>
                          <th scope="row">{planTitle(payment.planSnapshot)}</th>
                          <td data-label="Date">
                            {formatBillingDateTime(payment.completedAt || payment.createdAt)}
                          </td>
                          <td data-label="Method">
                            {payment.provider === "stripe" ? "Stripe sandbox" : humanize(payment.paymentMethod)}
                          </td>
                          <td data-label="Reference">
                            <span className="plan-reference">
                              <span>{payment.transactionReference}</span>
                              {payment.confirmationReference && (
                                <span className="plan-reference__second">
                                  Confirmation {payment.confirmationReference}
                                </span>
                              )}
                            </span>
                          </td>
                          <td data-label="Status">
                            <StatusTag status={payment.status} domain="payment" />
                          </td>
                          <td data-label="Amount" className="table__num">
                            <Money amount={payment.amount} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="plan-section__meta">
                  No payments yet. Each payment appears here with its reference and status.
                </p>
              )}
              {state.paymentPagination && (
                <Pagination
                  page={state.paymentPagination.page}
                  pages={state.paymentPagination.pages}
                  total={state.paymentPagination.total}
                  label="payments"
                  disabled={state.refreshing}
                  onPageChange={setPaymentPage}
                />
              )}
            </section>
          </div>
        )}
      </LoadState>

      <ConfirmDialog
        open={Boolean(trialEndsAt)}
        title="Start your free trial?"
        body={trialEndsAt
          ? "It ends on " + formatBillingDateTime(trialEndsAt) + ". Nothing is charged when it ends."
          : ""}
        confirmLabel="Start free trial"
        cancelLabel="Not now"
        busy={busy === "trial"}
        onConfirm={activateTrial}
        onCancel={() => setTrialEndsAt(null)}
      >
        {trialError && (
          <div className="alert alert--error plan-dialog-alert" role="alert">{trialError}</div>
        )}
      </ConfirmDialog>

      <Modal
        isOpen={Boolean(checkout)}
        variant="sheet"
        title={checkout ? planTitle(checkout.plan) : "Checkout"}
        onClose={closeCheckout}
      >
        {checkout && (
          <div className="plan-checkout">
            <dl className="plan-checkout__summary">
              <div>
                <dt>You pay</dt>
                <dd><Money amount={checkout.plan.price} className="figure" /> once</dd>
              </div>
              <div>
                <dt>You get</dt>
                <dd>
                  {formatPlanDuration(checkout.plan)} of the Family plan
                  {accessEndsAt
                    ? ", added after your current period ends on " + formatBillingDateTime(accessEndsAt) + ". No days are lost."
                    : ", starting when the payment completes."}
                </dd>
              </div>
            </dl>
            <div className="alert alert--info">
              {stripeEnabled
                ? "Stripe runs in sandbox mode here. It takes test cards only and never moves real money."
                : "This is a test payment. No real money moves, so do not enter real card or bank details."}
            </div>
            {stripeEnabled ? (
              <>
                <p>
                  Stripe opens its own secure test page. Use card 4242 4242 4242 4242, any future
                  expiry, and any CVC.
                </p>
                <div className="modal-actions">
                  <Button type="button" variant="secondary" onClick={closeCheckout}>
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    isLoading={busy === "stripe-checkout"}
                    disabled={Boolean(busy)}
                    onClick={beginStripeCheckout}
                  >
                    Continue to Stripe to pay {formatMoney(checkout.plan.price)}
                  </Button>
                </div>
              </>
            ) : !checkout.payment ? (
              <>
                <ChoiceChips
                  legend="Test payment method"
                  name="plan-payment-method"
                  value={paymentMethod}
                  disabled={Boolean(busy)}
                  onChange={setPaymentMethod}
                  options={PAYMENT_METHODS}
                />
                <div className="modal-actions">
                  <Button type="button" variant="secondary" disabled={Boolean(busy)} onClick={closeCheckout}>
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    isLoading={busy === "create-payment"}
                    disabled={Boolean(busy)}
                    onClick={beginCheckout}
                  >
                    Start test payment of {formatMoney(checkout.plan.price)}
                  </Button>
                </div>
              </>
            ) : (
              <>
                <div className="plan-checkout__pending" role="status">
                  <strong>The test payment is waiting.</strong>
                  <span>
                    Reference <span className="plan-reference">{checkout.payment.transactionReference}</span>.
                    Choose how it ends: closing this window cancels it.
                  </span>
                </div>
                <div className="modal-actions plan-checkout__outcomes">
                  <Button
                    type="button"
                    variant="ghost"
                    isLoading={busy === "cancel" || busy === "abandon"}
                    disabled={Boolean(busy)}
                    onClick={() => finishCheckout("cancel")}
                  >
                    Cancel payment
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    isLoading={busy === "failure"}
                    disabled={Boolean(busy)}
                    onClick={() => finishCheckout("failure")}
                  >
                    Make it fail
                  </Button>
                  <Button
                    type="button"
                    isLoading={busy === "success"}
                    disabled={Boolean(busy)}
                    onClick={() => finishCheckout("success")}
                  >
                    Complete payment
                  </Button>
                </div>
              </>
            )}
          </div>
        )}
      </Modal>
    </>
  );
}
