import { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Button } from "../../components/Button.jsx";
import { Textarea } from "../../components/Textarea.jsx";
import { ProfileForm } from "../../components/elderly/ProfileForm.jsx";
import { PROFILE_SECTIONS, ProfileListSection } from "../../components/elderly/ProfileListSection.jsx";
import {
  GENDER_OPTIONS,
  PROFILE_SECTION_KEYS,
  calculateAge,
  getMissingDetails,
  readProfileError,
} from "../../components/elderly/profileOptions.js";
import { ConfirmDialog } from "../../components/ui/ConfirmDialog.jsx";
import { LoadState, SkeletonText } from "../../components/ui/LoadState.jsx";
import { PageHeader } from "../../components/ui/PageHeader.jsx";
import { VisitTime } from "../../components/ui/VisitTime.jsx";
import { useAuth } from "../../context/AuthContext.jsx";
import { getRecipientName, useRecipient } from "../../context/RecipientContext.jsx";
import { useToast } from "../../context/ToastContext.jsx";
import { useAsync } from "../../hooks/useAsync.js";
import { normalizeApiError } from "../../services/api.js";
import { elderlyProfileService } from "../../services/elderlyProfileService.js";

const TAB_KEYS = ["overview", ...PROFILE_SECTION_KEYS];
const CARE_NOTES_LIMIT = 2000;

/**
 * Renders one label and value of the personal-information list.
 * @param {{label: string, children: import("react").ReactNode, wide?: boolean}} props - Label, value and width.
 * @returns {import("react").ReactElement} Definition-list item.
 * @sideEffects None.
 */
function Fact({ label, children, wide = false }) {
  return (
    <div className={wide ? "profile-facts__item profile-facts__item--wide" : "profile-facts__item"}>
      <dt>{label}</dt>
      <dd>{children || <span className="profile-facts__none">Not added</span>}</dd>
    </div>
  );
}

/**
 * A parent's profile: who they are, what the people caring for them need to
 * know, and who to call. Every section is edited in place.
 * @param {void} _unused - Route parameters provide the profile identifier.
 * @returns {import("react").ReactElement} Profile overview and health-record tabs.
 * @sideEffects Loads the profile; saves personal information and care notes; may archive the profile, refresh auth state and navigate.
 */
export function ElderlyProfileDetailPage() {
  const { profileId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user, refreshUser } = useAuth();
  const recipient = useRecipient();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const loaded = useAsync(() => elderlyProfileService.getProfile(profileId), [profileId]);
  const profile = loaded.data?.profile || null;

  const [isEditingPersonal, setIsEditingPersonal] = useState(false);
  const [personalErrors, setPersonalErrors] = useState({});
  const [isSavingPersonal, setIsSavingPersonal] = useState(false);
  const [isEditingNotes, setIsEditingNotes] = useState(false);
  const [notesDraft, setNotesDraft] = useState("");
  const [notesError, setNotesError] = useState("");
  const [isSavingNotes, setIsSavingNotes] = useState(false);
  const [addRequests, setAddRequests] = useState({});
  const [showArchive, setShowArchive] = useState(false);
  const [isArchiving, setIsArchiving] = useState(false);
  const [archiveError, setArchiveError] = useState("");

  const requestedTab = searchParams.get("tab");
  const activeTab = TAB_KEYS.includes(requestedTab) ? requestedTab : "overview";
  const permission = profile?.familyAccess?.permission;
  const canEdit = permission === "owner" || permission === "editor";
  const isOwner = permission === "owner";
  const wantsAdd = searchParams.get("add") === "1";
  const wantsEdit = searchParams.get("edit");

  useEffect(() => {
    // Another parent: close whatever was being edited for the previous one.
    setIsEditingPersonal(false);
    setIsEditingNotes(false);
    setPersonalErrors({});
    setNotesError("");
    setAddRequests({});
    setShowArchive(false);
  }, [profileId]);

  useEffect(() => {
    // `?tab=medications&add=1` (from "Still to add" and from other pages) opens that
    // section's add form; `?edit=notes|personal` opens the editor on the overview.
    // The instruction is then removed from the address so Back and reload do not repeat it.
    if (!profile || (!wantsAdd && !wantsEdit)) {
      return;
    }

    if (canEdit) {
      if (wantsAdd && PROFILE_SECTION_KEYS.includes(activeTab)) {
        setAddRequests((current) => ({ ...current, [activeTab]: (current[activeTab] || 0) + 1 }));
      }

      if (wantsEdit === "notes") {
        setNotesDraft(profile.personalInformation?.careNotes || "");
        setNotesError("");
        setIsEditingNotes(true);
      }

      if (wantsEdit === "personal") {
        setPersonalErrors({});
        setIsEditingPersonal(true);
      }
    }

    const next = new URLSearchParams(searchParams);
    next.delete("add");
    next.delete("edit");
    setSearchParams(next, { replace: true });
  }, [activeTab, canEdit, profile, searchParams, setSearchParams, wantsAdd, wantsEdit]);

  /**
   * Puts a saved profile on screen without reloading.
   * @param {object} nextProfile - Profile returned by a save.
   * @returns {void}
   * @sideEffects Updates the loaded profile.
   */
  function acceptProfile(nextProfile) {
    loaded.setData({ profile: nextProfile });
  }

  /**
   * Saves the personal-information card.
   * @param {{personalInformation: object}} value - Complete form value.
   * @returns {Promise<void>}
   * @sideEffects Calls the personal-information API, reloads the parent switcher, shows a toast.
   */
  async function savePersonal(value) {
    setIsSavingPersonal(true);
    setPersonalErrors({});

    try {
      const data = await elderlyProfileService.updatePersonalInformation(profileId, value.personalInformation);
      acceptProfile(data.profile);
      setIsEditingPersonal(false);
      showToast("Personal information saved", "success");
      // The name in the shell's parent switcher comes from the shared list.
      recipient.reload();
    } catch (error) {
      const { message, details } = readProfileError(normalizeApiError(error));
      setPersonalErrors({ ...details, form: message });
    } finally {
      setIsSavingPersonal(false);
    }
  }

  /**
   * Opens the care-notes editor with the stored text.
   * @returns {void}
   * @sideEffects Updates local editor state.
   */
  function startNotes() {
    setNotesDraft(profile.personalInformation?.careNotes || "");
    setNotesError("");
    setIsEditingNotes(true);
  }

  /**
   * Saves the care notes. The endpoint replaces the whole personal-information
   * object, so every stored value is sent back with the new notes.
   * @param {import("react").FormEvent<HTMLFormElement>} event - Form submission.
   * @returns {Promise<void>}
   * @sideEffects Calls the personal-information API and shows a toast.
   */
  async function saveNotes(event) {
    event.preventDefault();
    setIsSavingNotes(true);
    setNotesError("");

    try {
      const data = await elderlyProfileService.updatePersonalInformation(profileId, {
        ...profile.personalInformation,
        careNotes: notesDraft.trim(),
      });
      acceptProfile(data.profile);
      setIsEditingNotes(false);
      showToast("Care notes saved", "success");
      recipient.reload();
    } catch (error) {
      const { message, details } = readProfileError(normalizeApiError(error));
      setNotesError(Object.values(details)[0] || message);
    } finally {
      setIsSavingNotes(false);
    }
  }

  /**
   * Archives the current profile after confirmation.
   * @returns {Promise<void>}
   * @sideEffects Updates the profile's status, refreshes auth, shows feedback, and navigates.
   */
  async function handleArchive() {
    setIsArchiving(true);
    setArchiveError("");

    try {
      await elderlyProfileService.archiveProfile(profileId);
    } catch (error) {
      // The profile is still there: say so in the dialog instead of replacing the page.
      setArchiveError(normalizeApiError(error).message);
      setIsArchiving(false);
      return;
    }

    try {
      await refreshUser();
    } catch {
      // The archive itself succeeded; the parents list is open either way.
    }

    setIsArchiving(false);
    setShowArchive(false);
    showToast("Profile archived", "success");
    navigate("/elderly-profiles", { replace: true });
  }

  const knownProfile = profile || recipient.profiles.find((entry) => entry._id === profileId) || null;
  const personal = profile?.personalInformation || {};
  const displayName = knownProfile ? getRecipientName(knownProfile) : "Profile";
  const fullName = knownProfile?.personalInformation?.fullName || displayName;
  const age = calculateAge(personal.dateOfBirth);
  const metaParts = [];

  if (profile) {
    if (age !== null) {
      metaParts.push(`${age} years old`);
    }

    if (personal.district) {
      metaParts.push(personal.district);
    }
  }

  const severeAllergies = (profile?.allergies || []).filter((allergy) => allergy.severity === "severe");
  const contacts = profile?.emergencyContacts || [];
  const primaryContact = contacts.find((contact) => contact.isPrimary) || null;
  const missing = canEdit ? getMissingDetails(profile) : [];
  const isOnlyParent = recipient.status === "ready" && recipient.profiles.length <= 1;

  return (
    <>
      <PageHeader
        back={{ to: "/elderly-profiles", label: "Parents" }}
        title={fullName}
        meta={metaParts.length > 0 ? metaParts.join(" · ") : undefined}
        actions={profile ? (
          <nav className="profile-links" aria-label={`Care for ${displayName}`}>
            <Link className="button button--secondary" to={`/wellness/${profileId}`}>Health</Link>
            <Link className="button button--secondary" to={`/care-tasks/${profileId}`}>Care tasks</Link>
            <Link className="button button--primary" to="/caregivers">Book a visit</Link>
          </nav>
        ) : null}
      />

      <LoadState
        status={loaded.status}
        error={loaded.error}
        onRetry={loaded.reload}
        errorTitle="This profile did not load"
        loadingLabel="Loading profile"
        skeleton={<SkeletonText lines={6} />}
      >
        {() => (
          <div className="profile-page">
            {severeAllergies.length > 0 && (
              <div className="alert alert--error" role="status">
                <div className="profile-allergy-alert__text">
                  <strong className="alert__title">
                    Severe {severeAllergies.length === 1 ? "allergy" : "allergies"}: {severeAllergies.map((allergy) => allergy.allergen).join(", ")}
                  </strong>
                  {severeAllergies.length === 1 && severeAllergies[0].reaction
                    ? `${severeAllergies[0].reaction}. `
                    : ""}
                  Tell every new doctor, pharmacist and caregiver.
                  {activeTab !== "allergies" && (
                    <>
                      {" "}
                      <Link className="profile-allergy-alert__link" to="?tab=allergies" replace>View allergies</Link>
                    </>
                  )}
                </div>
              </div>
            )}

            {!canEdit && (
              <p className="profile-page__note">
                You can read this profile. Only its owner or an editor can change it.
              </p>
            )}

            <nav className="tabs" aria-label="Profile sections">
              {TAB_KEYS.map((key) => (
                <Link
                  key={key}
                  className="tabs__tab"
                  to={key === "overview" ? "?" : `?tab=${key}`}
                  replace
                  aria-current={activeTab === key ? "page" : undefined}
                >
                  {key === "overview" ? "Overview" : PROFILE_SECTIONS[key].tabLabel}
                  {key !== "overview" && <span className="tabular">{(profile[key] || []).length}</span>}
                </Link>
              ))}
            </nav>

            <div className="profile-overview" hidden={activeTab !== "overview"}>
              {missing.length > 0 && (
                <section className="block profile-missing" aria-labelledby="profile-missing-title">
                  <div>
                    <h2 className="block__label" id="profile-missing-title">Still to add</h2>
                    <p>
                      Only the basics were asked at the start. Add the rest when you have it to hand, in any order.
                    </p>
                  </div>
                  <ul className="profile-missing__list">
                    {missing.map((item) => (
                      <li key={item.key}>
                        <Link
                          className="button button--secondary"
                          to={item.open === "notes" ? "?edit=notes" : `?tab=${item.tab}&add=1`}
                          replace
                        >
                          Add {item.label.charAt(0).toLowerCase()}{item.label.slice(1)}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              <div className="profile-overview__columns">
                <section className="block profile-block" aria-labelledby="profile-personal-title">
                  <header className="profile-block__head">
                    <h2 className="block__label profile-block__label" id="profile-personal-title">Personal information</h2>
                    {canEdit && !isEditingPersonal && (
                      <Button
                        type="button"
                        variant="ghost"
                        className="profile-edge-button"
                        aria-label="Edit personal information"
                        onClick={() => {
                          setPersonalErrors({});
                          setIsEditingPersonal(true);
                        }}
                      >
                        Edit
                      </Button>
                    )}
                  </header>
                  {isEditingPersonal ? (
                    <ProfileForm
                      variant="personal"
                      idPrefix="personal"
                      initialProfile={profile}
                      onSubmit={savePersonal}
                      onCancel={() => setIsEditingPersonal(false)}
                      isSubmitting={isSavingPersonal}
                      errors={personalErrors}
                      submitLabel="Save personal information"
                    />
                  ) : (
                    <dl className="profile-facts">
                      {personal.preferredName && personal.preferredName !== personal.fullName && (
                        <Fact label="Known at home as">{personal.preferredName}</Fact>
                      )}
                      <Fact label="Date of birth">
                        {personal.dateOfBirth && (
                          <>
                            <VisitTime kind="date" value={personal.dateOfBirth} weekday={false} />
                            {age !== null && ` (${age})`}
                          </>
                        )}
                      </Fact>
                      <Fact label="Gender">
                        {GENDER_OPTIONS.find((option) => option.value === personal.gender)?.label || personal.gender}
                      </Fact>
                      <Fact label="Phone">
                        {personal.phone && (
                          <a className="profile-phone tabular" href={`tel:${personal.phone.replace(/[^+\d]/g, "")}`}>
                            {personal.phone}
                          </a>
                        )}
                      </Fact>
                      <Fact label="Blood group">
                        {personal.bloodGroup && personal.bloodGroup !== "unknown" ? personal.bloodGroup : null}
                      </Fact>
                      <Fact label="Language">{personal.preferredLanguage}</Fact>
                      <Fact label="Your relationship">{profile.familyAccess?.relationship || personal.familyRelationship}</Fact>
                      <Fact label="Home address" wide>
                        {personal.address && (
                          <>
                            <span className="profile-facts__address">{personal.address}</span>
                            <span className="profile-facts__sub">
                              {[personal.district && `${personal.district} district`, personal.division && `${personal.division} division`].filter(Boolean).join(", ")}
                            </span>
                          </>
                        )}
                      </Fact>
                    </dl>
                  )}
                </section>

                <div className="profile-overview__side">
                  <section className="block profile-block" aria-labelledby="profile-notes-title">
                    <header className="profile-block__head">
                      <h2 className="block__label profile-block__label" id="profile-notes-title">Care notes</h2>
                      {canEdit && !isEditingNotes && (
                        <Button type="button" variant="ghost" className="profile-edge-button" aria-label="Edit care notes" onClick={startNotes}>
                          {personal.careNotes ? "Edit" : "Add"}
                        </Button>
                      )}
                    </header>
                    {isEditingNotes ? (
                      <form className="form-grid" noValidate onSubmit={saveNotes}>
                        {notesError && <div className="alert alert--error" role="alert">{notesError}</div>}
                        <Textarea
                          id="profile-care-notes"
                          label="What should a caregiver know?"
                          hint="Routines, likes and dislikes, what helps on a hard day. Bangla or English."
                          rows={6}
                          maxLength={CARE_NOTES_LIMIT}
                          autoFocus
                          value={notesDraft}
                          onChange={(event) => setNotesDraft(event.target.value)}
                        />
                        <div className="profile-form__actions">
                          <Button type="submit" isLoading={isSavingNotes}>Save care notes</Button>
                          <Button type="button" variant="secondary" disabled={isSavingNotes} onClick={() => setIsEditingNotes(false)}>
                            Cancel
                          </Button>
                        </div>
                      </form>
                    ) : personal.careNotes ? (
                      <p className="profile-notes">{personal.careNotes}</p>
                    ) : (
                      <p className="profile-block__empty">
                        Nothing written yet. Routines, preferences and what helps on a hard day belong here.
                      </p>
                    )}
                  </section>

                  <section className="block profile-block" aria-labelledby="profile-contact-title">
                    <header className="profile-block__head">
                      <h2 className="block__label profile-block__label" id="profile-contact-title">First to call</h2>
                      {contacts.length > 0 && (
                        <Link className="button button--ghost profile-edge-button" to="?tab=emergencyContacts" replace>
                          All contacts
                        </Link>
                      )}
                    </header>
                    {primaryContact ? (
                      <div className="profile-contact">
                        <strong className="profile-contact__name">{primaryContact.name}</strong>
                        <span className="profile-contact__relation">{primaryContact.relationship}</span>
                        <a className="profile-phone tabular" href={`tel:${primaryContact.phone.replace(/[^+\d]/g, "")}`}>
                          {primaryContact.phone}
                        </a>
                      </div>
                    ) : (
                      <>
                        <p className="profile-block__empty">
                          {contacts.length > 0
                            ? "None of the contacts is marked as the one to call first."
                            : "No emergency contact has been added."}
                        </p>
                        {canEdit && (
                          <div>
                            <Link
                              className="button button--secondary"
                              to={contacts.length > 0 ? "?tab=emergencyContacts" : "?tab=emergencyContacts&add=1"}
                              replace
                            >
                              {contacts.length > 0 ? "Choose a contact" : "Add a contact"}
                            </Link>
                          </div>
                        )}
                      </>
                    )}
                  </section>
                </div>
              </div>

              {isOwner && (
                <section className="profile-archive" aria-labelledby="profile-archive-title">
                  <div>
                    <h2 id="profile-archive-title">Archive this profile</h2>
                    <p>
                      For a parent who is no longer cared for through ProbashiCare. The record is kept, but it cannot be opened or restored in the app.
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    className="profile-remove-button profile-edge-button"
                    onClick={() => {
                      setArchiveError("");
                      setShowArchive(true);
                    }}
                  >
                    Archive profile
                  </Button>
                </section>
              )}
            </div>

            {PROFILE_SECTION_KEYS.map((key) => (
              <div key={key} hidden={activeTab !== key}>
                <ProfileListSection
                  sectionKey={key}
                  profile={profile}
                  canEdit={canEdit}
                  addRequest={addRequests[key] || 0}
                  accountName={user?.name || ""}
                  onSaved={acceptProfile}
                />
              </div>
            ))}
          </div>
        )}
      </LoadState>

      <ConfirmDialog
        open={showArchive}
        title={`Archive ${displayName}'s profile?`}
        body={`${displayName} will leave your list of parents. The record is kept, but it cannot be opened or restored in the app.`}
        confirmLabel="Archive profile"
        cancelLabel="Keep profile"
        tone="danger"
        busy={isArchiving}
        onConfirm={handleArchive}
        onCancel={() => setShowArchive(false)}
      >
        {isOnlyParent && (
          <p>
            {displayName} is the only parent on your account. After archiving you will be asked to add a parent, and Today, visits and reports stay closed until you do.
          </p>
        )}
        {archiveError && <div className="alert alert--error" role="alert">{archiveError}</div>}
      </ConfirmDialog>
    </>
  );
}
