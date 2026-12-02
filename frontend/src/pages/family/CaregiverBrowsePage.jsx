import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Button } from "../../components/Button.jsx";
import {
  BadgeCheckIcon,
  BriefcaseIcon,
  CalendarIcon,
  MapPinIcon,
  SearchIcon,
  StarIcon,
} from "../../components/Icons.jsx";
import { Pagination } from "../../components/Pagination.jsx";
import { Avatar } from "../../components/ui/Avatar.jsx";
import { CareNote } from "../../components/ui/CareNote.jsx";
import { ChoiceChips } from "../../components/ui/ChoiceChips.jsx";
import { LoadState } from "../../components/ui/LoadState.jsx";
import { Money } from "../../components/ui/Money.jsx";
import { PageHeader } from "../../components/ui/PageHeader.jsx";
import { VisitTime } from "../../components/ui/VisitTime.jsx";
import { apiMessage } from "../../components/booking/apiMessage.js";
import { CaregiverBookingModal } from "../../components/booking/CaregiverBookingModal.jsx";
import { RatingStars } from "../../components/booking/RatingStars.jsx";
import {
  availabilityPattern,
  nextAvailableSlots,
  serviceLabel,
  shortName,
  shortWeekday,
} from "../../components/booking/bookingFormat.js";
import { PremiumFeatureGate, PremiumRequiredNotice } from "../../components/subscription/PremiumFeatureGate.jsx";
import { useSubscription } from "../../context/SubscriptionContext.jsx";
import { useAsync } from "../../hooks/useAsync.js";
import { CARE_ZONE_LABEL } from "../../lib/careTime.js";
import { formatViewerDate, plural } from "../../lib/format.js";
import { api } from "../../services/api.js";
import { caregiverFeedbackService } from "../../services/caregiverFeedbackService.js";

const CAREGIVERS_PER_PAGE = 10;
const REVIEWS_PER_PAGE = 5;
const DAYS = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
];
const SERVICE_TYPES = [
  "companionship",
  "personal-care",
  "medical-support",
  "post-surgery",
  "overnight",
  "rehabilitation",
];
const SERVICE_OPTIONS = [
  { value: "", label: "All services" },
  ...SERVICE_TYPES.map((type) => ({ value: type, label: serviceLabel(type) })),
];
const DAY_OPTIONS = [
  { value: "", label: "Any day" },
  ...DAYS.map((day) => ({ value: day, label: shortWeekday(day) })),
];
const EMPTY_FILTERS = {
  serviceType: "",
  day: "",
  search: "",
};

/**
 * Shows the published reviews of one caregiver, loaded when the section opens.
 * Reviews are anonymous: the API returns no family name.
 * @param {{caregiverId: string}} props - Caregiver user identifier.
 * @returns {import("react").ReactElement} Review list with its own loading, error and empty states.
 * @sideEffects Calls GET /caregivers/:id/reviews.
 */
function CaregiverReviews({ caregiverId }) {
  const [page, setPage] = useState(1);
  const reviews = useAsync(
    () => caregiverFeedbackService.listCaregiverReviews(caregiverId, { page, limit: REVIEWS_PER_PAGE }),
    [caregiverId, page],
    { isEmpty: (data) => !data?.reviews?.length },
  );

  return (
    <LoadState
      status={reviews.status}
      error={reviews.error ? apiMessage(reviews.error) : undefined}
      onRetry={reviews.reload}
      errorTitle="The reviews did not load"
      empty={{ title: "No written reviews to show yet" }}
    >
      {() => (
        <>
          <ul className="browse-reviews">
            {reviews.data.reviews.map((review) => (
              <li className="browse-reviews__item" key={review.id}>
                <RatingStars value={review.rating} />
                {review.feedback ? (
                  <CareNote
                    text={review.feedback}
                    author={`A family who booked · ${formatViewerDate(review.createdAt)}`}
                  />
                ) : (
                  <p className="browse-reviews__plain">
                    Rating only, no written review · {formatViewerDate(review.createdAt)}
                  </p>
                )}
              </li>
            ))}
          </ul>
          <Pagination
            page={reviews.data.pagination?.page || page}
            pages={reviews.data.pagination?.pages || 1}
            total={reviews.data.pagination?.total || reviews.data.reviews.length}
            label="reviews"
            onPageChange={setPage}
          />
        </>
      )}
    </LoadState>
  );
}

/**
 * Displays one verified caregiver as a panel, using only marketplace-safe profile data.
 * @param {{caregiver: object, onBook: (caregiver: object) => void}} props - Public caregiver profile and booking handler.
 * @returns {import("react").ReactElement} One caregiver panel.
 * @sideEffects Toggles its own explanations and may open the booking flow.
 */
function CaregiverRow({ caregiver, onBook }) {
  const [isAboutOpen, setIsAboutOpen] = useState(false);
  const [isVerifiedOpen, setIsVerifiedOpen] = useState(false);
  const aboutId = useId();
  const verifiedId = useId();
  // Memoised on the caregiver's own array: a `|| []` fallback here would be a new array every render.
  const availability = useMemo(() => caregiver.availability || [], [caregiver.availability]);
  const services = caregiver.supportedServiceTypes || [];
  const nextSlots = useMemo(() => nextAvailableSlots(availability, { count: 2 }), [availability]);
  const weeklyHours = useMemo(() => availabilityPattern(availability), [availability]);
  const firstName = shortName(caregiver.name, "this caregiver");
  const hasExperience = typeof caregiver.yearsOfExperience === "number";
  const hasRate = typeof caregiver.hourlyRate === "number";

  return (
    <li className="panel browse-card">
      <div className="browse-card__top">
        <Avatar name={caregiver.name} size="lg" className="browse-card__avatar" />

        <div className="browse-card__identity">
          <div className="browse-card__heading">
            <h2 className="browse-card__name">{caregiver.name}</h2>
            <button
              type="button"
              className="tag tag--success browse-verified"
              aria-expanded={isVerifiedOpen}
              aria-controls={verifiedId}
              title="Application and identity document read by a ProbashiCare administrator."
              onClick={() => setIsVerifiedOpen((current) => !current)}
            >
              <BadgeCheckIcon size={14} aria-hidden="true" />
              Reviewed
            </button>
          </div>
          <p className="browse-card__rating">
            <StarIcon size={16} aria-hidden="true" className="browse-card__star" />
            {caregiver.reviewCount ? (
              <span>
                <strong className="tabular">{Number(caregiver.averageRating).toFixed(1)}</strong>
                <span className="sr-only"> out of 5</span>
                {" · "}
                {plural(caregiver.reviewCount, "review")}
              </span>
            ) : (
              <span>No reviews yet</span>
            )}
          </p>
        </div>

        <p className="browse-card__rate">
          {hasRate ? (
            <>
              <Money amount={caregiver.hourlyRate} className="figure" />
              <span className="figure__unit">per hour</span>
            </>
          ) : (
            <span className="figure__unit">Rate on request</span>
          )}
        </p>
      </div>

      {isVerifiedOpen && (
        <p className="browse-card__note" id={verifiedId}>
          Reviewed means a ProbashiCare administrator read this caregiver&apos;s application and identity
          document and approved them before they were listed here. It is not a police check or a check of
          medical qualifications.
        </p>
      )}

      <ul className="browse-card__facts">
        {caregiver.serviceArea && (
          <li className="browse-card__fact">
            <MapPinIcon size={18} aria-hidden="true" className="browse-card__icon" />
            <span>{caregiver.serviceArea}</span>
          </li>
        )}
        {hasExperience && (
          <li className="browse-card__fact">
            <BriefcaseIcon size={18} aria-hidden="true" className="browse-card__icon" />
            <span>
              {caregiver.yearsOfExperience === 1 ? "1 year" : `${caregiver.yearsOfExperience} years`} of experience
            </span>
          </li>
        )}
        <li className="browse-card__fact">
          <CalendarIcon size={18} aria-hidden="true" className="browse-card__icon" />
          {nextSlots.length > 0 ? (
            <span>
              <span className="browse-card__label">Next available</span>{" "}
              {nextSlots.map((slot, index) => (
                <span key={slot.date + slot.timeSlot}>
                  {index > 0 && " · "}
                  <VisitTime
                    date={slot.date}
                    slot={slot.timeSlot}
                    zoneLabel={index === nextSlots.length - 1 ? "full" : "none"}
                  />
                </span>
              ))}
            </span>
          ) : (
            <span>No weekly hours listed yet, so this caregiver cannot be booked.</span>
          )}
        </li>
      </ul>

      {services.length > 0 && (
        <ul className="browse-card__services" aria-label="Services">
          {services.map((service) => (
            <li className="browse-chip" key={service}>{serviceLabel(service)}</li>
          ))}
        </ul>
      )}

      <div className="browse-card__foot">
        <Button
          type="button"
          variant="ghost"
          className="browse-card__more"
          aria-expanded={isAboutOpen}
          aria-controls={aboutId}
          onClick={() => setIsAboutOpen((current) => !current)}
        >
          {isAboutOpen ? "Show less" : `About ${firstName}, weekly hours and reviews`}
        </Button>
        <Button
          type="button"
          className="browse-card__book"
          disabled={!availability.length}
          onClick={() => onBook(caregiver)}
        >
          Check dates and book
        </Button>
      </div>

      {isAboutOpen && (
        <div className="browse-about" id={aboutId}>
          {caregiver.bio && <p className="browse-about__bio">{caregiver.bio}</p>}
          <dl className="browse-about__facts">
            {weeklyHours.length > 0 && (
              <div>
                <dt>Weekly hours</dt>
                <dd>
                  {weeklyHours.map((line) => (
                    <span className="browse-about__line" key={line}>{line}</span>
                  ))}
                  <span className="browse-about__line browse-about__line--quiet">{CARE_ZONE_LABEL}</span>
                </dd>
              </div>
            )}
            {caregiver.languages?.length > 0 && (
              <div>
                <dt>Languages</dt>
                <dd>{caregiver.languages.join(", ")}</dd>
              </div>
            )}
            {caregiver.skills?.length > 0 && (
              <div>
                <dt>Skills</dt>
                <dd>{caregiver.skills.join(", ")}</dd>
              </div>
            )}
            {(hasRate || typeof caregiver.monthlyRate === "number") && (
              <div>
                <dt>Fee</dt>
                <dd>
                  {hasRate && (
                    <span className="browse-about__line"><Money amount={caregiver.hourlyRate} /> an hour</span>
                  )}
                  {typeof caregiver.monthlyRate === "number" && (
                    <span className="browse-about__line"><Money amount={caregiver.monthlyRate} /> a month</span>
                  )}
                  <span className="browse-about__line browse-about__line--quiet">
                    Paid to the caregiver directly. ProbashiCare does not collect it.
                  </span>
                </dd>
              </div>
            )}
          </dl>
          {caregiver.reviewCount > 0 && (
            <section className="browse-about__reviews" aria-label={`Reviews of ${caregiver.name}`}>
              <h3 className="browse-about__heading">
                What families said
              </h3>
              <CaregiverReviews caregiverId={caregiver._id} />
            </section>
          )}
        </div>
      )}
    </li>
  );
}

/**
 * Displays the protected caregiver marketplace for family accounts.
 * @returns {import("react").ReactElement} Filterable, paginated caregiver directory.
 * @sideEffects Loads caregivers and may open the booking sheet or the Premium explanation.
 */
export function CaregiverBrowsePage() {
  const subscription = useSubscription();
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [page, setPage] = useState(1);
  const [selectedCaregiver, setSelectedCaregiver] = useState(null);
  const [showPremiumGate, setShowPremiumGate] = useState(false);
  const resultsRef = useRef(null);
  const isFirstFilterRun = useRef(true);

  // The service and day filters are answered by the API; the text search
  // narrows that answer in the browser, so every filter applies at once.
  const directory = useAsync(async ({ signal }) => {
    const response = await api.get("/caregivers", {
      params: {
        serviceType: filters.serviceType || undefined,
        day: filters.day || undefined,
      },
      signal,
    });

    return response.data.data.caregivers || [];
  }, []);
  const reloadDirectory = directory.reload;

  useEffect(() => {
    if (isFirstFilterRun.current) {
      isFirstFilterRun.current = false;
      return;
    }

    // Keep the current rows on screen until the filtered answer arrives.
    reloadDirectory({ silent: true });
  }, [filters.serviceType, filters.day, reloadDirectory]);

  /**
   * Changes one filter and returns to the first page of results.
   * @param {"serviceType"|"day"|"search"} name - Filter name.
   * @param {string} value - New value ("" clears it).
   * @returns {void}
   * @sideEffects Updates filter and pagination state; a service or day change reloads the directory.
   */
  function changeFilter(name, value) {
    setFilters((current) => ({
      ...current,
      [name]: value,
    }));
    setPage(1);
  }

  /**
   * Clears every caregiver filter and restores the full directory.
   * @returns {void}
   * @sideEffects Resets filter and pagination state.
   */
  function clearFilters() {
    setFilters(EMPTY_FILTERS);
    setPage(1);
  }

  /**
   * Moves to another page of results and brings the top of the list into view.
   * @param {number} nextPage - Page number.
   * @returns {void}
   * @sideEffects Updates pagination state and scrolls.
   */
  function changePage(nextPage) {
    setPage(nextPage);
    resultsRef.current?.scrollIntoView({ block: "start" });
  }

  /**
   * Opens booking, or the Premium explanation when the family is known not to
   * have Premium. While access is still loading or could not be checked the
   * sheet opens and the server decides (`PREMIUM_REQUIRED`).
   * @param {object} caregiver - Selected marketplace caregiver.
   * @returns {void}
   * @sideEffects Opens the booking sheet or the Premium feature gate.
   */
  function openBookingModal(caregiver) {
    if (subscription.isPremium === false) {
      setShowPremiumGate(true);
      return;
    }

    setSelectedCaregiver(caregiver);
  }

  const query = filters.search.trim().toLowerCase();
  const loadedCaregivers = directory.data || [];
  const matchingCaregivers = query
    ? loadedCaregivers.filter((caregiver) => (
      (caregiver.name + " " + (caregiver.bio || "") + " " + (caregiver.serviceArea || ""))
        .toLowerCase()
        .includes(query)
    ))
    : loadedCaregivers;
  const hasFilters = Boolean(filters.serviceType || filters.day || query);
  const isLoaded = directory.status === "ready" || directory.status === "empty";
  const status = isLoaded ? (matchingCaregivers.length ? "ready" : "empty") : directory.status;
  const totalPages = Math.ceil(matchingCaregivers.length / CAREGIVERS_PER_PAGE);
  const currentPage = Math.min(page, Math.max(totalPages, 1));
  const firstIndex = (currentPage - 1) * CAREGIVERS_PER_PAGE;
  const visibleCaregivers = matchingCaregivers.slice(firstIndex, firstIndex + CAREGIVERS_PER_PAGE);

  return (
    <>
      <PageHeader
        title="Find a caregiver"
        meta="Everyone listed has had their application reviewed and approved by an administrator."
      />

      {subscription.isPremium === false && (
        <PremiumRequiredNotice
          className="browse-premium"
          returnTo="/caregivers"
          actionLabel={subscription.data?.subscription?.trialUsed === false ? "Start free trial" : "See plans"}
        >
          <strong className="alert__title">Browsing is free. Booking needs the Family plan.</strong>
          Start the free 7-day trial, or choose Monthly (৳1,499) or Yearly (৳1,250 a month). Visits you
          have already booked carry on.
        </PremiumRequiredNotice>
      )}

      <section className="browse-filters" aria-label="Filter caregivers">
        <label className="field browse-search">
          <span className="sr-only">Search caregivers by name or area</span>
          <span className="browse-search__box">
            <SearchIcon size={18} aria-hidden="true" className="browse-search__icon" />
            <input
              className="input browse-search__input"
              type="search"
              value={filters.search}
              placeholder="Search by name or area"
              autoComplete="off"
              onChange={(event) => changeFilter("search", event.target.value)}
            />
          </span>
        </label>
        <div className="browse-filters__scroll">
          <div className="browse-filters__track">
            <ChoiceChips
              legend="Service"
              name="browse-service"
              value={filters.serviceType}
              onChange={(value) => changeFilter("serviceType", value)}
              options={SERVICE_OPTIONS}
            />
          </div>
        </div>
        <div className="browse-filters__scroll">
          <div className="browse-filters__track">
            <ChoiceChips
              legend="Works on"
              name="browse-day"
              value={filters.day}
              onChange={(value) => changeFilter("day", value)}
              options={DAY_OPTIONS}
            />
          </div>
        </div>
      </section>

      <div className="browse-results" ref={resultsRef}>
        <p className="browse-results__count" role="status">
          {isLoaded
            ? `${plural(matchingCaregivers.length, "caregiver")}${hasFilters ? (matchingCaregivers.length === 1 ? " matches your filters" : " match your filters") : ""}`
            : directory.status === "loading"
              ? "Finding caregivers"
              : ""}
        </p>
        {hasFilters && (
          <Button type="button" variant="ghost" className="browse-results__clear" onClick={clearFilters}>
            Clear filters
          </Button>
        )}
      </div>

      <LoadState
        status={status}
        error={directory.error ? apiMessage(directory.error) : undefined}
        onRetry={directory.reload}
        errorTitle="The caregivers did not load"
        loadingLabel="Loading caregivers"
        empty={hasFilters
          ? {
            title: "No caregivers match these filters",
            body: "Widen the search: choose “Any day” or “All services”, or shorten what you typed. Caregivers set their own working days and areas.",
            action: (
              <Button type="button" variant="secondary" onClick={clearFilters}>
                Clear filters
              </Button>
            ),
          }
          : {
            title: "No caregivers are listed yet",
            body: "A caregiver appears here once an administrator has reviewed and approved their application.",
          }}
      >
        {() => (
          <>
            <ul className="browse-list" aria-label="Caregivers" aria-busy={directory.refreshing || undefined}>
              {visibleCaregivers.map((caregiver) => (
                <CaregiverRow
                  key={caregiver._id}
                  caregiver={caregiver}
                  onBook={openBookingModal}
                />
              ))}
            </ul>
            <Pagination
              page={currentPage}
              pages={totalPages}
              total={matchingCaregivers.length}
              label="caregivers"
              disabled={directory.refreshing}
              onPageChange={changePage}
            />
          </>
        )}
      </LoadState>

      <CaregiverBookingModal
        caregiver={selectedCaregiver}
        initialServiceType={filters.serviceType}
        onClose={() => setSelectedCaregiver(null)}
      />
      <PremiumFeatureGate
        isOpen={showPremiumGate}
        featureName="Creating a new caregiver booking"
        returnTo="/caregivers"
        onClose={() => setShowPremiumGate(false)}
      />
    </>
  );
}
