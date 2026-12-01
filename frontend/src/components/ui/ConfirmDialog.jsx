import { Button } from "../Button.jsx";
import { Modal } from "../Modal.jsx";

/**
 * Asks for confirmation before an action that cannot simply be undone:
 * accept / cancel a booking, cancel approved essentials, cancel a doctor
 * visit, submit a report, post a review, start a trial, archive a profile,
 * delete a task, delete the account. (Reversible actions use a toast with Undo.)
 *
 *   <ConfirmDialog
 *     open={isCancelling}
 *     title="Cancel Friday's visit?"
 *     body="Shahana will be told. You can book again at any time."
 *     confirmLabel="Cancel visit"
 *     tone="danger"
 *     busy={isSaving}
 *     onConfirm={cancelVisit}
 *     onCancel={() => setIsCancelling(false)}
 *   />
 *
 * The title asks the question; the confirm label repeats the verb ("Cancel
 * visit", never "Yes" or "OK"). Focus starts on the safe choice for a
 * destructive action.
 *
 * @param {{open: boolean, title: import("react").ReactNode, body?: import("react").ReactNode, confirmLabel?: string, cancelLabel?: string, tone?: "default"|"danger", busy?: boolean, onConfirm: () => void, onCancel: () => void, children?: import("react").ReactNode}} props - Open state, question, explanation, button labels, tone, busy state and handlers. `children` render below the body (e.g. reason chips).
 * @returns {import("react").ReactElement|null} Dialog when open.
 * @sideEffects Calls `onConfirm` or `onCancel`.
 */
export function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel = "Confirm",
  cancelLabel = "Go back",
  tone = "default",
  busy = false,
  onConfirm,
  onCancel,
  children,
}) {
  const isDanger = tone === "danger";

  return (
    <Modal
      isOpen={open}
      title={title}
      onClose={busy ? () => {} : onCancel}
      role="alertdialog"
      hideClose
      className="modal--confirm"
    >
      {body && <p>{body}</p>}
      {children}
      <div className="modal-actions">
        <Button
          type="button"
          variant="secondary"
          disabled={busy}
          onClick={onCancel}
          data-autofocus={isDanger ? "" : undefined}
        >
          {cancelLabel}
        </Button>
        <Button
          type="button"
          variant={isDanger ? "danger" : "primary"}
          isLoading={busy}
          onClick={onConfirm}
          data-autofocus={isDanger ? undefined : ""}
        >
          {confirmLabel}
        </Button>
      </div>
    </Modal>
  );
}
