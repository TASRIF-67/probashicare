import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AuthLayout } from "../../components/AuthLayout.jsx";
import { Button } from "../../components/Button.jsx";
import {
  BadgeCheckIcon,
  CalendarIcon,
  FileTextIcon,
  SendIcon,
  UploadIcon,
  UserPlusIcon,
} from "../../components/Icons.jsx";
import { Input } from "../../components/Input.jsx";
import { SignupModeToggle } from "../../components/SignupModeToggle.jsx";
import { useAuth } from "../../context/AuthContext.jsx";
import { useToast } from "../../context/ToastContext.jsx";
import { useAuthRedirect } from "../../hooks/useAuthRedirect.js";
import { normalizeApiError } from "../../services/api.js";
import { authService } from "../../services/authService.js";
import {
  GoogleFirst,
  PASSWORD_HINT,
  focusFirstInvalid,
  rememberPendingEmail,
} from "./authParts.jsx";

const SIGNUP_COPY = {
  family: {
    title: "Create a family account",
    nextTitle: "What happens next",
    next: [
      { icon: SendIcon, text: "We email you a link to confirm your address." },
      { icon: UserPlusIcon, text: "You sign in and add your parent: name, date of birth, gender, your relationship, district and address." },
      { icon: CalendarIcon, text: "You can look through caregivers straight away. Booking a caregiver needs the Family plan, free for the first 7 days." },
    ],
  },
  caregiver: {
    title: "Apply as a caregiver",
    nextTitle: "Before you start",
    next: [
      { icon: SendIcon, text: "We email you a link to confirm your address." },
      { icon: FileTextIcon, text: "You fill in an application: experience, skills, languages, the area you cover, your rates and the hours you can work. It saves as a draft." },
      { icon: UploadIcon, text: "You may be asked to upload an identity document." },
      { icon: BadgeCheckIcon, text: "An administrator reads the application. Applying is free; once it is approved, a one-time ৳500 joining fee lets families find and book you." },
    ],
  },
};

const SIGNUP_PATHS = {
  family: "/signup",
  caregiver: "/caregiver/signup",
};

/**
 * Lists what follows sign-up, one point per tinted icon square. It is drawn twice
 * and shown once: inside the frame's grey story panel beside the form from 900 px,
 * and as its own grey panel below the form on smaller screens, so the form's first
 * field stays on the first screen of a phone.
 * @param {{copy: {nextTitle: string, next: Array<{icon: import("react").ComponentType<object>, text: string}>}, placement: "beside"|"below"}} props - The active mode's copy and where this instance sits.
 * @returns {import("react").ReactElement} Short list of points.
 * @sideEffects None.
 */
function SignupNext({ copy, placement }) {
  const className = placement === "below"
    ? "panel auth-story auth-story--below"
    : "auth-story auth-story--beside";

  return (
    <div className={className}>
      <h2 className="auth-story-title">{copy.nextTitle}</h2>
      <ol className="auth-story-list">
        {copy.next.map((point) => {
          const Icon = point.icon;

          return (
            <li className="auth-story-point" key={point.text}>
              <span className="icon-tile" aria-hidden="true"><Icon size={18} /></span>
              <span>{point.text}</span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/**
 * Renders the Family and Caregiver signup experience.
 * @param {object} props - Signup route properties.
 * @param {"family"|"caregiver"} [props.initialMode] - Account type selected by the route.
 * @returns {import("react").ReactElement} Mode-aware signup form with Family-only Google signup.
 * @sideEffects Changes the accent, creates accounts, sends verification email, or starts a Family Google session.
 */
export function SignupPage({ initialMode = "family" }) {
  const [mode, setMode] = useState(initialMode);
  const [familyForm, setFamilyForm] = useState({
    name: "",
    email: "",
    password: "",
  });
  const [caregiverForm, setCaregiverForm] = useState({
    name: "",
    email: "",
    phone: "",
    password: "",
  });
  const [errorsByMode, setErrorsByMode] = useState({
    family: {},
    caregiver: {},
  });
  const [messagesByMode, setMessagesByMode] = useState({
    family: "",
    caregiver: "",
  });
  const [resendStateByMode, setResendStateByMode] = useState({
    family: {
      isSending: false,
      message: "",
      error: "",
    },
    caregiver: {
      isSending: false,
      message: "",
      error: "",
    },
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { user, loginWithGoogle } = useAuth();
  const { showToast } = useToast();
  const redirectAfterLogin = useAuthRedirect();
  const navigate = useNavigate();
  const formRef = useRef(null);
  const hasRedirectedRef = useRef(false);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    // Someone who is already signed in has no use for this form: send them on.
    if (user && !hasRedirectedRef.current) {
      hasRedirectedRef.current = true;
      redirectAfterLogin(user);
    }
  }, [user, redirectAfterLogin]);

  /**
   * Changes signup mode without discarding either form. The address follows the
   * mode (`/signup` or `/caregiver/signup`) so a refresh, the Back button and the
   * page title agree with what is on screen, and anything already typed that both
   * forms share is carried across.
   * @param {"family"|"caregiver"} nextMode - Newly selected account type.
   * @returns {void}
   * @sideEffects Updates page state and replaces the current history entry.
   */
  function handleModeChange(nextMode) {
    if (nextMode !== "family" && nextMode !== "caregiver") return;

    const source = mode === "family" ? familyForm : caregiverForm;
    const setTarget = nextMode === "family" ? setFamilyForm : setCaregiverForm;

    setTarget(function carrySharedValues(current) {
      return {
        ...current,
        name: current.name || source.name,
        email: current.email || source.email,
        password: current.password || source.password,
      };
    });
    setMode(nextMode);
    navigate(SIGNUP_PATHS[nextMode], { replace: true });
  }

  /**
   * Updates one field in the active signup form and clears its validation error.
   * @param {import("react").ChangeEvent<HTMLInputElement>} event - Changed signup input.
   * @returns {void}
   * @sideEffects Updates the active form and error state.
   */
  function handleChange(event) {
    const fieldName = event.target.name;
    const fieldValue = event.target.value;

    if (mode === "family") {
      setFamilyForm(function updateFamilyForm(current) {
        return {
          ...current,
          [fieldName]: fieldValue,
        };
      });
    } else {
      setCaregiverForm(function updateCaregiverForm(current) {
        return {
          ...current,
          [fieldName]: fieldValue,
        };
      });
    }

    setErrorsByMode(function clearFieldError(current) {
      return {
        ...current,
        [mode]: {
          ...current[mode],
          [fieldName]: undefined,
          ...(fieldName === "password" ? { confirmPassword: undefined } : {}),
          form: undefined,
        },
      };
    });
  }

  /**
   * Creates the active email and password account type.
   * @param {import("react").FormEvent<HTMLFormElement>} event - Signup form submission.
   * @returns {Promise<void>} Resolves after the signup request finishes.
   * @sideEffects Calls the Family or Caregiver signup API and triggers verification delivery.
   */
  async function handleSubmit(event) {
    event.preventDefault();
    setIsSubmitting(true);

    setErrorsByMode(function clearCurrentErrors(current) {
      return {
        ...current,
        [mode]: {},
      };
    });

    try {
      let data;

      if (mode === "family") {
        data = await authService.signup(familyForm);
      } else {
        // The API requires a matching confirmation. The password is typed once,
        // with the show-password control to check it, and sent as both values.
        data = await authService.caregiverSignup({
          ...caregiverForm,
          confirmPassword: caregiverForm.password,
        });
      }

      rememberPendingEmail(data.email || (mode === "family" ? familyForm.email : caregiverForm.email));

      setMessagesByMode(function storeSuccessMessage(current) {
        return {
          ...current,
          [mode]: data.message,
        };
      });
      setResendStateByMode(function clearOldResendState(current) {
        return {
          ...current,
          [mode]: {
            isSending: false,
            message: "",
            error: "",
          },
        };
      });
    } catch (requestError) {
      const normalizedError = normalizeApiError(requestError);

      setErrorsByMode(function storeRequestErrors(current) {
        return {
          ...current,
          [mode]: {
            ...(normalizedError.details || {}),
            form: normalizedError.message,
          },
        };
      });
      focusFirstInvalid(formRef.current);
    } finally {
      setIsSubmitting(false);
    }
  }

  /**
   * Returns from the "check your inbox" state to the form, with every value kept,
   * so a mistyped address can be corrected.
   * @returns {void}
   * @sideEffects Clears the active mode's success message and resend feedback.
   */
  function handleUseDifferentEmail() {
    setMessagesByMode(function clearSuccessMessage(current) {
      return {
        ...current,
        [mode]: "",
      };
    });
    setResendStateByMode(function clearResendState(current) {
      return {
        ...current,
        [mode]: {
          isSending: false,
          message: "",
          error: "",
        },
      };
    });
  }

  /**
   * Creates or signs into a Family account through Google.
   * @param {{credential?: string}} result - Google Identity Services response.
   * @returns {Promise<void>} Resolves after the Google authentication request finishes.
   * @sideEffects Calls Family Google authentication, shows feedback, and redirects.
   */
  async function handleGoogleSuccess(result) {
    if (!result.credential) {
      return;
    }

    try {
      hasRedirectedRef.current = true;
      const signedInUser = await loginWithGoogle(result.credential);
      showToast("Signed in with Google.", "success");
      redirectAfterLogin(signedInUser);
    } catch (requestError) {
      hasRedirectedRef.current = false;
      const normalizedError = normalizeApiError(requestError);

      setErrorsByMode(function storeGoogleError(current) {
        return {
          ...current,
          family: {
            form: normalizedError.message,
          },
        };
      });
    }
  }

  /**
   * Shows a stable message when Google signup cannot finish.
   * @returns {void}
   * @sideEffects Updates the Family signup error state.
   */
  function handleGoogleError() {
    setErrorsByMode(function storeGoogleDialogError(current) {
      return {
        ...current,
        family: {
          form: "Google sign-up was not completed.",
        },
      };
    });
  }

  /**
   * Requests a replacement verification email for the completed signup mode.
   * @returns {Promise<void>}
   * @sideEffects Calls the resend API and updates visible delivery feedback.
   */
  async function handleResendVerification() {
    const activeForm = mode === "family"
      ? familyForm
      : caregiverForm;
    const email = activeForm.email.trim();

    setResendStateByMode(function markResendBusy(current) {
      return {
        ...current,
        [mode]: {
          isSending: true,
          message: "",
          error: "",
        },
      };
    });

    try {
      const result = await authService.resendVerification(email);

      setResendStateByMode(function showResendSuccess(current) {
        return {
          ...current,
          [mode]: {
            isSending: false,
            message: result.message,
            error: "",
          },
        };
      });
    } catch (requestError) {
      const normalizedError = normalizeApiError(requestError);

      setResendStateByMode(function showResendError(current) {
        return {
          ...current,
          [mode]: {
            isSending: false,
            message: "",
            error: normalizedError.message,
          },
        };
      });
    }
  }

  const copy = SIGNUP_COPY[mode];
  const errors = errorsByMode[mode];
  const message = messagesByMode[mode];
  const resendState = resendStateByMode[mode];
  const isFamilyMode = mode === "family";
  const loginPath = isFamilyMode ? "/login" : "/login?mode=caregiver";
  const verificationEmail = (isFamilyMode
    ? familyForm.email
    : caregiverForm.email).trim();
  // The server reports a confirmation mismatch under its own key; the password is
  // typed once here, so that message belongs to the password field.
  const passwordError = errors.password || errors.confirmPassword;
  const hasFieldErrors = Boolean(errors.name || errors.email || errors.phone || passwordError);

  if (message) {
    return (
      <AuthLayout
        layout="single"
        title="Check your inbox"
        description={message}
        variant={mode}
      >
        <div className="auth-panel">
          <p role="status">
            The confirmation link is for <strong className="auth-address">{verificationEmail}</strong>.
          </p>
          <p className="auth-muted">
            Open the link, then sign in with the password you just chose.
            The link works for 24 hours.
          </p>
          {resendState.message && (
            <p className="auth-feedback" role="status">
              {resendState.message}
            </p>
          )}
          {resendState.error && (
            <div className="alert alert--error" role="alert">
              {resendState.error}
            </div>
          )}
          <div className="auth-actions">
            <Link
              className="button button--primary button--block"
              to={loginPath}
              state={{ email: verificationEmail }}
            >
              Go to sign in
            </Link>
            <Button
              type="button"
              variant="secondary"
              block
              isLoading={resendState.isSending}
              onClick={handleResendVerification}
            >
              Send the email again
            </Button>
            <Button type="button" variant="ghost" block onClick={handleUseDifferentEmail}>
              Use a different email
            </Button>
          </div>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title={copy.title}
      variant={mode}
      story={<SignupNext copy={copy} placement="beside" />}
    >
      <div className="auth-panel">
        <SignupModeToggle
          value={mode}
          onChange={handleModeChange}
        />

        {isFamilyMode && (
          <GoogleFirst
            text="signup_with"
            onSuccess={handleGoogleSuccess}
            onError={handleGoogleError}
          />
        )}

        <form className="form-grid" ref={formRef} noValidate onSubmit={handleSubmit}>
          {errors.form && (
            <div className="alert alert--error" role="alert">
              {hasFieldErrors ? "Check the fields marked below." : errors.form}
            </div>
          )}

          {isFamilyMode ? (
            <>
              <Input
                id="family-name"
                name="name"
                label="Your name"
                autoComplete="name"
                autoCapitalize="words"
                value={familyForm.name}
                onChange={handleChange}
                error={errors.name}
                required
              />
              <Input
                id="family-email"
                name="email"
                type="email"
                label="Email address"
                autoComplete="email"
                inputMode="email"
                autoCapitalize="none"
                spellCheck={false}
                value={familyForm.email}
                onChange={handleChange}
                error={errors.email}
                required
              />
              <Input
                id="family-password"
                name="password"
                type="password"
                label="Password"
                hint={PASSWORD_HINT}
                showPasswordToggle
                autoComplete="new-password"
                autoCapitalize="none"
                minLength="8"
                value={familyForm.password}
                onChange={handleChange}
                error={passwordError}
                required
              />
            </>
          ) : (
            <>
              <Input
                id="caregiver-name"
                name="name"
                label="Full name"
                autoComplete="name"
                autoCapitalize="words"
                value={caregiverForm.name}
                onChange={handleChange}
                error={errors.name}
                required
              />
              <Input
                id="caregiver-email"
                name="email"
                type="email"
                label="Email address"
                autoComplete="email"
                inputMode="email"
                autoCapitalize="none"
                spellCheck={false}
                value={caregiverForm.email}
                onChange={handleChange}
                error={errors.email}
                required
              />
              <Input
                id="caregiver-phone-signup"
                name="phone"
                type="tel"
                label="Phone number"
                hint={"A mobile number you answer, for example 01712\u00A0345678."}
                autoComplete="tel"
                inputMode="tel"
                value={caregiverForm.phone}
                onChange={handleChange}
                error={errors.phone}
                required
              />
              <Input
                id="caregiver-password"
                name="password"
                type="password"
                label="Password"
                hint={PASSWORD_HINT}
                showPasswordToggle
                autoComplete="new-password"
                autoCapitalize="none"
                minLength="8"
                value={caregiverForm.password}
                onChange={handleChange}
                error={passwordError}
                required
              />
            </>
          )}

          <Button type="submit" block isLoading={isSubmitting}>
            {isFamilyMode ? "Create family account" : "Create caregiver account"}
          </Button>
        </form>

        <ul className="auth-links">
          <li>
            Already have an account?{" "}
            <Link className="auth-link" to={loginPath}>Sign in</Link>
          </li>
        </ul>

        <SignupNext copy={copy} placement="below" />
      </div>
    </AuthLayout>
  );
}
