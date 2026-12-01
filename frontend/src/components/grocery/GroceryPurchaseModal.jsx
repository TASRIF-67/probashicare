import { useEffect, useId, useState } from "react";
import { Button } from "../Button.jsx";
import { Input } from "../Input.jsx";
import { Modal } from "../Modal.jsx";
import { Textarea } from "../Textarea.jsx";
import { ChoiceChips } from "../ui/ChoiceChips.jsx";
import { Money } from "../ui/Money.jsx";
import { formatMoney, plural } from "../../lib/format.js";
import { EssentialsAmountField } from "./EssentialsAmountField.jsx";
import { StoreLocator } from "./StoreLocator.jsx";
import {
  NOTE_MAX_LENGTH,
  RECEIPT_ACCEPT,
  checkReceiptFile,
  getArrangementOptions,
  getParentName,
} from "./essentialsModel.js";

/**
 * Creates an empty manual store snapshot accepted by the backend contract.
 * @returns {{source: string, externalId: string, name: string, category: string, address: string, phone: string, latitude: null, longitude: null}} Empty store record.
 * @sideEffects None.
 */
function createManualStore() {
  return {
    source: "manual",
    externalId: "",
    name: "",
    category: "local shop",
    address: "",
    phone: "",
    latitude: null,
    longitude: null,
  };
}

/**
 * Records a local purchase (caregiver) or a remote order (family): the total
 * and how it was paid. Shop, reference, note and receipt are optional and sit
 * behind "Add details". The API requires a total greater than zero and a
 * payment arrangement (recordGroceryPurchase).
 * @param {{request: object|null, role: "family"|"caregiver", isSubmitting: boolean, error: string, onClose: () => void, onSubmit: (payload: object, receiptFile: File|null) => Promise<void>}} props - Workflow state and handlers.
 * @returns {import("react").ReactElement|null} Purchase/order sheet.
 * @sideEffects Resets local form fields and calls the supplied submit handler.
 */
export function GroceryPurchaseModal({
  request,
  role,
  isSubmitting,
  error,
  onClose,
  onSubmit,
}) {
  const formId = useId();
  const receiptId = useId();
  const [actualTotal, setActualTotal] = useState("");
  const [paymentArrangement, setPaymentArrangement] = useState("");
  const [externalOrderReference, setExternalOrderReference] = useState("");
  const [purchaseNote, setPurchaseNote] = useState("");
  const [storeMode, setStoreMode] = useState("manual");
  const [selectedStore, setSelectedStore] = useState(null);
  const [manualStore, setManualStore] = useState(createManualStore());
  const [showDetails, setShowDetails] = useState(false);
  const [receiptFile, setReceiptFile] = useState(null);
  const [receiptError, setReceiptError] = useState("");
  const requestId = request?._id;

  useEffect(() => {
    if (!requestId) {
      return;
    }

    let defaultArrangement = "caregiver-paid-reimbursement-pending";

    if (role === "family") {
      defaultArrangement = "family-paid-store-directly";
    }

    setActualTotal("");
    setPaymentArrangement(defaultArrangement);
    setExternalOrderReference("");
    setPurchaseNote("");
    setStoreMode("manual");
    setSelectedStore(null);
    setManualStore(createManualStore());
    setShowDetails(false);
    setReceiptFile(null);
    setReceiptError("");
  }, [requestId, role]);

  /**
   * Replaces one manual store field without mutating prior state.
   * @param {string} field - Store field name.
   * @param {string} value - New field value.
   * @returns {void}
   * @sideEffects Updates local manual-store state.
   */
  function updateManualStore(field, value) {
    setManualStore((current) => {
      return {
        ...current,
        [field]: value,
      };
    });
  }

  const total = Number(actualTotal);
  const approved = Number(request?.approvedBudget);
  let missing = "";

  if (!actualTotal) {
    missing = role === "family" ? "Enter the order total." : "Enter what you paid.";
  } else if (!(total > 0)) {
    missing = "The total must be more than zero.";
  } else if (!paymentArrangement) {
    missing = "Choose how it was paid.";
  }

  const overBy = total > 0 && approved > 0 && total > approved ? Math.round((total - approved) * 100) / 100 : 0;

  /**
   * Builds and sends the shared purchase contract.
   * @param {import("react").FormEvent<HTMLFormElement>} event - Form event.
   * @returns {Promise<void>}
   * @sideEffects Calls the supplied asynchronous purchase handler.
   */
  async function handleSubmit(event) {
    event.preventDefault();

    if (missing || isSubmitting) {
      return;
    }

    let store = selectedStore;

    if (storeMode === "manual") {
      store = manualStore.name ? manualStore : null;
    }

    await onSubmit(
      {
        actualTotal: Number(actualTotal),
        paymentArrangement,
        externalOrderReference,
        purchaseNote,
        selectedStore: store,
      },
      receiptFile,
    );
  }

  /**
   * Keeps a chosen receipt until the purchase is saved (a receipt can only be
   * uploaded once purchase details exist).
   * @param {import("react").ChangeEvent<HTMLInputElement>} event - File input event.
   * @returns {void}
   * @sideEffects Updates the pending receipt and its validation message.
   */
  function handleReceiptChange(event) {
    const file = event.target.files?.[0] || null;
    const problem = file ? checkReceiptFile(file) : "";

    setReceiptError(problem);
    setReceiptFile(problem ? null : file);

    if (problem) {
      event.target.value = "";
    }
  }

  const isFamily = role === "family";
  const title = isFamily ? "Record your order" : "Record purchase";
  const isDirty = Boolean(
    actualTotal
      || externalOrderReference
      || purchaseNote
      || manualStore.name
      || manualStore.address
      || selectedStore
      || receiptFile,
  );

  let submitLabel = title;

  if (!missing) {
    submitLabel = isFamily ? `Record order of ${formatMoney(total)}` : `Record ${formatMoney(total)} paid`;
  }

  return (
    <Modal
      isOpen={Boolean(request)}
      title={title}
      variant="sheet"
      className="essentials-purchase"
      dirty={isDirty && !isSubmitting}
      onClose={onClose}
      footer={
        request && (
          <>
            <Button type="button" variant="secondary" disabled={isSubmitting} onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" form={formId} isLoading={isSubmitting} disabled={Boolean(missing)}>
              {submitLabel}
            </Button>
          </>
        )
      }
    >
      {request && (
        <form className="essentials-sheet" id={formId} noValidate onSubmit={handleSubmit}>
          <p className="essentials-sheet__context">
            {getParentName(request)} · {plural(request.items.length, "item")} · approved{" "}
            <Money amount={request.approvedBudget} />
          </p>
          <EssentialsAmountField
            label={isFamily ? "Order total" : "Total paid"}
            value={actualTotal}
            onChange={setActualTotal}
            allowDecimal
            autoFocus
            large
            hint={missing && actualTotal ? missing : undefined}
          />
          {overBy > 0 && (
            <div className="alert alert--warning" role="status">
              <div>
                {formatMoney(overBy)} over the approved {formatMoney(approved)}. You can still record it;{" "}
                {isFamily ? "the caregiver" : "the family"} will see the difference.
              </div>
            </div>
          )}
          <ChoiceChips
            legend="How was it paid?"
            name="essentials-payment-arrangement"
            value={paymentArrangement}
            onChange={setPaymentArrangement}
            options={getArrangementOptions(role)}
            hint="ProbashiCare records the arrangement only. Money is paid or reimbursed outside the platform."
          />

          {!showDetails && (
            <div>
              <Button type="button" variant="ghost" aria-expanded="false" onClick={() => setShowDetails(true)}>
                Add details
              </Button>
              <p className="field__hint">Shop, reference, note and receipt. All optional.</p>
            </div>
          )}

          {showDetails && (
            <div className="essentials-sheet__details">
              <fieldset className="essentials-sheet__group">
                <legend className="essentials-sheet__legend">Shop</legend>
                {storeMode === "manual" ? (
                  <>
                    <div className="form-grid form-grid--two">
                      <Input
                        label="Shop name"
                        maxLength={160}
                        value={manualStore.name}
                        onChange={(event) => updateManualStore("name", event.target.value)}
                      />
                      <Input
                        label="Area or address"
                        maxLength={400}
                        value={manualStore.address}
                        onChange={(event) => updateManualStore("address", event.target.value)}
                      />
                    </div>
                    <div>
                      <Button type="button" variant="ghost" onClick={() => setStoreMode("map")}>
                        Show nearby stores
                      </Button>
                    </div>
                  </>
                ) : (
                  <>
                    {selectedStore && (
                      <p className="essentials-sheet__chosen" role="status">
                        <strong>Chosen: {selectedStore.name}</strong>
                        <span>{selectedStore.address || selectedStore.category}</span>
                      </p>
                    )}
                    <StoreLocator selectedStore={selectedStore} onSelect={setSelectedStore} />
                    <div>
                      <Button type="button" variant="ghost" onClick={() => setStoreMode("manual")}>
                        Type the shop instead
                      </Button>
                    </div>
                  </>
                )}
              </fieldset>
              <Input
                label="Order or reference number"
                maxLength={160}
                value={externalOrderReference}
                onChange={(event) => setExternalOrderReference(event.target.value)}
              />
              <Textarea
                label={isFamily ? "Note for the caregiver" : "Note for the family"}
                rows={2}
                maxLength={NOTE_MAX_LENGTH}
                value={purchaseNote}
                onChange={(event) => setPurchaseNote(event.target.value)}
              />
              <div className="field">
                <label className="field__label" htmlFor={receiptId}>Receipt or cash memo</label>
                <input
                  id={receiptId}
                  className="input"
                  type="file"
                  accept={RECEIPT_ACCEPT}
                  aria-invalid={receiptError ? true : undefined}
                  aria-describedby={`${receiptId}-hint`}
                  onChange={handleReceiptChange}
                />
                <p id={`${receiptId}-hint`} className="field__hint">
                  A photo or PDF, up to 5 MB. It is uploaded once the {isFamily ? "order" : "purchase"} is saved, and
                  can be added later from the request.
                </p>
                {receiptError && <p className="field__error" role="alert">{receiptError}</p>}
              </div>
            </div>
          )}

          {error && <div className="alert alert--error" role="alert">{error}</div>}
          {missing && !actualTotal && <p className="field__hint">{missing}</p>}
        </form>
      )}
    </Modal>
  );
}
