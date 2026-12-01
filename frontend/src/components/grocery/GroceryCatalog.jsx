import { useState } from "react";
import { MinusIcon, PlusIcon } from "../Icons.jsx";
import { Button } from "../Button.jsx";
import { Input } from "../Input.jsx";
import { Select } from "../Select.jsx";
import { ChoiceChips } from "../ui/ChoiceChips.jsx";

const CATALOG_IMAGE_PATH = "/catalog/grocery-catalog-sprite.png";
const MAXIMUM_ITEMS = 30;
const MAXIMUM_QUANTITY = 10000;

// The sprite was photographed on warm paper. This filter scales the channels so
// that ground reads as white, and the pictures sit on the page without a tint.
const GROUND_FILTER_ID = "grocery-catalog-ground";
const GROUND_FILTER_MATRIX = "1.03 0 0 0 0  0 1.05 0 0 0  0 0 1.08 0 0  0 0 0 1 0";

const CATEGORY_OPTIONS = [
  { value: "all", label: "All" },
  { value: "grocery", label: "Groceries" },
  { value: "household", label: "Household" },
  { value: "personal-care", label: "Personal care" },
  { value: "pharmacy", label: "Health" },
];

const UNIT_OPTIONS = [
  "item",
  "kg",
  "gram",
  "litre",
  "bottle",
  "packet",
  "box",
  "dozen",
  "loaf",
  "roll",
  "sachet",
  "strip",
  "tube",
];

const GROCERY_CATALOG = [
  { id: "rice", name: "Rice", category: "grocery", unit: "kg", row: 0, column: 0 },
  { id: "lentils", name: "Red lentils", category: "grocery", unit: "kg", row: 0, column: 1 },
  { id: "oil", name: "Cooking oil", category: "grocery", unit: "litre", row: 0, column: 2 },
  { id: "eggs", name: "Eggs", category: "grocery", unit: "dozen", row: 0, column: 3 },
  { id: "milk", name: "Milk", category: "grocery", unit: "litre", row: 1, column: 0 },
  { id: "bread", name: "Bread", category: "grocery", unit: "loaf", row: 1, column: 1 },
  { id: "bananas", name: "Bananas", category: "grocery", unit: "dozen", row: 1, column: 2 },
  { id: "apples", name: "Apples", category: "grocery", unit: "kg", row: 1, column: 3 },
  { id: "soap", name: "Bath soap", category: "personal-care", unit: "item", row: 2, column: 0 },
  { id: "toothpaste", name: "Toothpaste", category: "personal-care", unit: "tube", row: 2, column: 1 },
  { id: "tissue", name: "Tissue roll", category: "household", unit: "roll", row: 2, column: 2 },
  { id: "adult-diapers", name: "Adult diapers", category: "personal-care", unit: "packet", row: 2, column: 3 },
  { id: "ors", name: "Oral saline", category: "pharmacy", unit: "sachet", row: 3, column: 0 },
  { id: "bandages", name: "Adhesive bandages", category: "pharmacy", unit: "packet", row: 3, column: 1 },
  { id: "sanitizer", name: "Hand sanitizer", category: "personal-care", unit: "bottle", row: 3, column: 2 },
  { id: "water", name: "Drinking water", category: "grocery", unit: "bottle", row: 3, column: 3 },
];

/**
 * Creates a fresh custom-item draft.
 * @returns {{name: string, category: string, quantity: string, unit: string, notes: string}} Blank custom item.
 * @sideEffects None.
 */
function createCustomItemDraft() {
  return {
    name: "",
    category: "grocery",
    quantity: "1",
    unit: "item",
    notes: "",
  };
}

/**
 * Finds a catalog item in the current cart.
 * @param {object[]} items - Current cart items.
 * @param {string} catalogId - Stable catalog identifier.
 * @returns {number} Matching item index or -1 when absent.
 * @sideEffects None.
 */
function findCartItemIndex(items, catalogId) {
  for (let index = 0; index < items.length; index += 1) {
    if (items[index].catalogId === catalogId) {
      return index;
    }
  }

  return -1;
}

/**
 * Returns catalog entries matching the selected category and search text.
 * @param {string} category - Active category filter.
 * @param {string} searchText - User-entered search text.
 * @returns {object[]} Visible catalog items.
 * @sideEffects None.
 */
function getVisibleCatalogItems(category, searchText) {
  const visibleItems = [];
  const normalizedSearch = searchText.trim().toLowerCase();

  for (const item of GROCERY_CATALOG) {
    const matchesCategory = category === "all" || item.category === category;
    const matchesSearch = !normalizedSearch
      || item.name.toLowerCase().includes(normalizedSearch);

    if (matchesCategory && matchesSearch) {
      visibleItems.push(item);
    }
  }

  return visibleItems;
}

/**
 * Turns the items of an earlier request back into cart items. An item that is
 * in the catalogue (same name and unit) is linked to it, so its quantity
 * control also shows in the catalogue.
 * @param {object[]} requestItems - Items of a previous request.
 * @returns {object[]} Cart items.
 * @sideEffects None.
 */
export function toCartItems(requestItems) {
  const usedCatalogIds = new Set();

  return (requestItems || []).slice(0, MAXIMUM_ITEMS).map((item, index) => {
    const match = GROCERY_CATALOG.find(
      (entry) =>
        entry.name.toLowerCase() === String(item.name).trim().toLowerCase()
        && entry.unit === item.unit
        && !usedCatalogIds.has(entry.id),
    );

    if (match) {
      usedCatalogIds.add(match.id);
    }

    return {
      catalogId: match ? match.id : `repeat-${index}-${item._id || item.name}`,
      name: item.name,
      category: item.category || "grocery",
      quantity: Number(item.quantity) || 1,
      unit: item.unit,
      notes: item.notes || "",
    };
  });
}

/**
 * Changes one cart quantity by a step and removes the row when it reaches zero.
 * @param {object[]} items - Current cart.
 * @param {number} itemIndex - Cart item position.
 * @param {number} change - Positive or negative quantity change.
 * @returns {object[]} Next cart.
 * @sideEffects None.
 */
function stepCartQuantity(items, itemIndex, change) {
  const nextItems = [];

  for (let index = 0; index < items.length; index += 1) {
    const item = items[index];

    if (index !== itemIndex) {
      nextItems.push(item);
      continue;
    }

    const nextQuantity = Math.round((Number(item.quantity) + change) * 100) / 100;

    if (nextQuantity > 0) {
      nextItems.push({
        ...item,
        quantity: Math.min(nextQuantity, MAXIMUM_QUANTITY),
      });
    }
  }

  return nextItems;
}

/**
 * Sets one cart quantity to a typed value.
 * @param {object[]} items - Current cart.
 * @param {number} itemIndex - Cart item position.
 * @param {number} quantity - New quantity, greater than zero.
 * @returns {object[]} Next cart.
 * @sideEffects None.
 */
function setCartQuantity(items, itemIndex, quantity) {
  return items.map((item, index) => (index === itemIndex ? { ...item, quantity } : item));
}

/**
 * Removes one cart item completely.
 * @param {object[]} items - Current cart.
 * @param {number} itemIndex - Cart item position.
 * @returns {object[]} Next cart.
 * @sideEffects None.
 */
function removeCartItem(items, itemIndex) {
  return items.filter((_, index) => index !== itemIndex);
}

/**
 * Renders one cropped product image from the local catalog sprite. The sprite
 * is a 4 x 4 sheet with a thin gutter round each picture; the picture is
 * enlarged slightly so the gutter falls outside the frame.
 * @param {{item: object}} props - Catalog item containing its grid position.
 * @returns {import("react").ReactElement} Decorative catalog image (the name is printed beside it).
 * @sideEffects Loads the shared local sprite image.
 */
function CatalogProductImage({ item }) {
  const imageStyle = {
    left: `${-(item.column * 108 + 4)}%`,
    top: `${-(item.row * 108 + 4)}%`,
    // Set inline so the reference always resolves against this document.
    filter: `url(#${GROUND_FILTER_ID})`,
  };

  return (
    <span className="grocery-product__image">
      <img
        src={CATALOG_IMAGE_PATH}
        alt=""
        draggable="false"
        loading="lazy"
        style={imageStyle}
      />
    </span>
  );
}

/**
 * Minus, quantity, plus. The quantity can also be typed (10 kg should not take
 * ten taps, and half a kilo should be possible).
 * @param {{label: string, quantity: number, onStep: (change: number) => void, onSet: (quantity: number) => void}} props - Item name and handlers.
 * @returns {import("react").ReactElement} Quantity stepper.
 * @sideEffects Calls the handlers.
 */
function QuantityStepper({ label, quantity, onStep, onSet }) {
  const [draft, setDraft] = useState(null);
  const willRemove = Number(quantity) <= 1;

  return (
    <div className="grocery-stepper" role="group" aria-label={`${label} quantity`}>
      <button
        type="button"
        className="grocery-stepper__button"
        aria-label={willRemove ? `Take ${label} off the request` : `One less: ${label}`}
        onClick={() => {
          setDraft(null);
          onStep(-1);
        }}
      >
        <MinusIcon size={20} aria-hidden="true" />
      </button>
      <input
        className="grocery-stepper__value"
        type="text"
        inputMode="decimal"
        autoComplete="off"
        size={3}
        aria-label={`${label} quantity`}
        value={draft ?? String(quantity)}
        onFocus={(event) => event.target.select()}
        onChange={(event) => {
          const text = event.target.value.replace(/[^\d.]/g, "").slice(0, 7);
          const typed = Number(text);
          setDraft(text);

          if (text && Number.isFinite(typed) && typed > 0 && typed <= MAXIMUM_QUANTITY) {
            onSet(typed);
          }
        }}
        onBlur={() => setDraft(null)}
      />
      <button
        type="button"
        className="grocery-stepper__button"
        aria-label={`One more: ${label}`}
        onClick={() => {
          setDraft(null);
          onStep(1);
        }}
      >
        <PlusIcon size={20} aria-hidden="true" />
      </button>
    </div>
  );
}

/**
 * Displays the searchable product catalogue. Tapping "Add" puts an item in the
 * request with quantity 1 and turns the button into a quantity stepper. Things
 * that are not in the catalogue are added by name.
 * @param {{items: object[], onChange: (items: object[]) => void}} props - Cart state and update handler.
 * @returns {import("react").ReactElement} Catalogue with quantity controls and the custom item form.
 * @sideEffects Updates cart items through the supplied handler.
 */
export function GroceryCatalog({ items, onChange }) {
  const [category, setCategory] = useState("all");
  const [searchText, setSearchText] = useState("");
  const [isCustomItemOpen, setIsCustomItemOpen] = useState(false);
  const [customItem, setCustomItem] = useState(createCustomItemDraft);
  const [customItemError, setCustomItemError] = useState("");
  const visibleCatalogItems = getVisibleCatalogItems(category, searchText);
  const isFull = items.length >= MAXIMUM_ITEMS;

  /**
   * Adds one catalog item or increases its existing quantity.
   * @param {object} catalogItem - Selected predefined item.
   * @returns {void}
   * @sideEffects Calls onChange with a new cart array.
   */
  function addCatalogItem(catalogItem) {
    const itemIndex = findCartItemIndex(items, catalogItem.id);

    if (itemIndex !== -1) {
      onChange(stepCartQuantity(items, itemIndex, 1));
      return;
    }

    if (items.length >= MAXIMUM_ITEMS) {
      return;
    }

    onChange([
      ...items,
      {
        catalogId: catalogItem.id,
        name: catalogItem.name,
        category: catalogItem.category,
        quantity: 1,
        unit: catalogItem.unit,
        notes: "",
      },
    ]);
  }

  /**
   * Updates one custom-item draft field.
   * @param {string} field - Draft field name.
   * @param {string} value - New field value.
   * @returns {void}
   * @sideEffects Updates custom-item state.
   */
  function updateCustomItem(field, value) {
    setCustomItem(function updateDraft(current) {
      return {
        ...current,
        [field]: value,
      };
    });
    setCustomItemError("");
  }

  /**
   * Opens the small custom-item editor and reuses the current search text.
   * @returns {void}
   * @sideEffects Updates the custom-item draft and reveals its editor.
   */
  function openCustomItemEditor() {
    let selectedCategory = category;

    if (selectedCategory === "all") {
      selectedCategory = "grocery";
    }

    setCustomItem({
      name: searchText.trim(),
      category: selectedCategory,
      quantity: "1",
      unit: "item",
      notes: "",
    });
    setCustomItemError("");
    setIsCustomItemOpen(true);
  }

  /**
   * Adds the custom item draft to the request cart.
   * @returns {void}
   * @sideEffects Validates local fields and updates cart/custom-item state.
   */
  function addCustomItem() {
    const itemName = customItem.name.trim();
    const quantity = Number(customItem.quantity);

    if (!itemName) {
      setCustomItemError("Enter an item name.");
      return;
    }

    if (!Number.isFinite(quantity) || quantity <= 0) {
      setCustomItemError("Choose a quantity greater than zero.");
      return;
    }

    if (items.length >= MAXIMUM_ITEMS) {
      setCustomItemError("A request can contain at most 30 items.");
      return;
    }

    const nextItems = [];

    for (const item of items) {
      nextItems.push(item);
    }

    nextItems.push({
      catalogId: `custom-${Date.now()}`,
      name: itemName,
      category: customItem.category,
      quantity,
      unit: customItem.unit,
      notes: customItem.notes.trim(),
    });

    onChange(nextItems);
    setCustomItem(createCustomItemDraft());
    setCustomItemError("");
    setIsCustomItemOpen(false);
  }

  return (
    <section className="panel essentials-panel grocery-catalog" aria-labelledby="grocery-catalog-title">
      <svg className="grocery-catalog__filter" width="0" height="0" aria-hidden="true" focusable="false">
        <filter id={GROUND_FILTER_ID} colorInterpolationFilters="sRGB">
          <feColorMatrix type="matrix" values={GROUND_FILTER_MATRIX} />
        </filter>
      </svg>
      <h2 className="essentials-section-title" id="grocery-catalog-title">Add items</h2>

      <div className="grocery-catalog__filters">
        <label className="field">
          <span className="sr-only">Search the catalogue</span>
          <input
            className="input"
            type="search"
            enterKeyHint="search"
            value={searchText}
            placeholder="Search rice, soap, saline"
            onChange={(event) => setSearchText(event.target.value)}
          />
        </label>
        <ChoiceChips
          legend="Category"
          hideLegend
          name="grocery-category"
          value={category}
          onChange={setCategory}
          options={CATEGORY_OPTIONS}
        />
      </div>

      {isFull && (
        <p className="field__hint" role="status">
          A request holds up to 30 items. Remove one to add another, or send this request and start a second.
        </p>
      )}

      {visibleCatalogItems.length > 0 ? (
        <ul className="grocery-products">
          {visibleCatalogItems.map((catalogItem) => {
            const cartIndex = findCartItemIndex(items, catalogItem.id);
            const cartItem = cartIndex >= 0 ? items[cartIndex] : null;

            return (
              <li className="grocery-product" key={catalogItem.id} data-added={cartItem ? "" : undefined}>
                <CatalogProductImage item={catalogItem} />
                <span className="grocery-product__text">
                  <span className="grocery-product__name">{catalogItem.name}</span>
                  <span className="grocery-product__unit">per {catalogItem.unit}</span>
                </span>
                <span className="grocery-product__control">
                  {cartItem ? (
                    <QuantityStepper
                      label={catalogItem.name}
                      quantity={cartItem.quantity}
                      onStep={(change) => onChange(stepCartQuantity(items, cartIndex, change))}
                      onSet={(quantity) => onChange(setCartQuantity(items, cartIndex, quantity))}
                    />
                  ) : (
                    <Button
                      type="button"
                      variant="secondary"
                      className="grocery-product__add"
                      disabled={isFull}
                      aria-label={`Add ${catalogItem.name}`}
                      onClick={() => addCatalogItem(catalogItem)}
                    >
                      Add
                    </Button>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="grocery-catalog__none">
          Nothing in the catalogue matches{searchText.trim() ? ` "${searchText.trim()}"` : " this category"}. Add it by
          name below.
        </p>
      )}

      {isCustomItemOpen ? (
        <div className="grocery-custom" role="group" aria-labelledby="custom-item-title">
          <h3 className="grocery-custom__title" id="custom-item-title">Something not in the catalogue</h3>
          <div className="grocery-custom__grid">
            <Input
              label="Item name"
              maxLength={120}
              value={customItem.name}
              data-autofocus=""
              autoFocus
              fieldClassName="grocery-custom__name"
              onChange={(event) => updateCustomItem("name", event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  addCustomItem();
                }
              }}
            />
            <Input
              label="Quantity"
              inputMode="decimal"
              value={customItem.quantity}
              onChange={(event) => updateCustomItem("quantity", event.target.value.replace(/[^\d.]/g, ""))}
            />
            <Select
              label="Unit"
              value={customItem.unit}
              options={UNIT_OPTIONS}
              onChange={(event) => updateCustomItem("unit", event.target.value)}
            />
          </div>
          {customItemError && (
            <p className="field__error" role="alert">{customItemError}</p>
          )}
          <div className="cluster">
            <Button type="button" variant="secondary" onClick={addCustomItem}>
              Add to the request
            </Button>
            <Button type="button" variant="ghost" onClick={() => setIsCustomItemOpen(false)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <div>
          <Button type="button" variant="ghost" aria-expanded="false" disabled={isFull} onClick={openCustomItemEditor}>
            Add something not listed
          </Button>
        </div>
      )}
    </section>
  );
}

/**
 * The request so far: every item with its quantity control, including things
 * that are not in the catalogue.
 * @param {{items: object[], error?: string, onChange: (items: object[]) => void}} props - Cart state and update handler.
 * @returns {import("react").ReactElement} Request list.
 * @sideEffects Updates cart items through the supplied handler.
 */
export function GroceryCart({ items, error = "", onChange }) {
  return (
    <section
      className="panel essentials-panel grocery-cart"
      id="essentials-your-request"
      aria-labelledby="grocery-cart-title"
    >
      <h2 className="essentials-section-title" id="grocery-cart-title">
        Your request
        {items.length > 0 && <span className="count">{items.length}</span>}
      </h2>
      {items.length === 0 ? (
        <p className="grocery-cart__empty">
          Nothing added yet. Tap Add on an item, or repeat your last request.
        </p>
      ) : (
        <ul className="grocery-cart__items">
          {items.map((item, index) => (
            <li className="grocery-cart__item" key={item.catalogId}>
              <span className="grocery-cart__text">
                <span className="grocery-cart__name">{item.name}</span>
                <span className="grocery-cart__unit">
                  {item.unit}
                  {item.notes ? ` · ${item.notes}` : ""}
                </span>
                <button
                  type="button"
                  className="grocery-cart__remove"
                  aria-label={`Remove ${item.name} from the request`}
                  onClick={() => onChange(removeCartItem(items, index))}
                >
                  Remove
                </button>
              </span>
              <QuantityStepper
                label={item.name}
                quantity={item.quantity}
                onStep={(change) => onChange(stepCartQuantity(items, index, change))}
                onSet={(quantity) => onChange(setCartQuantity(items, index, quantity))}
              />
            </li>
          ))}
        </ul>
      )}
      {error && <p className="field__error" role="alert">{error}</p>}
    </section>
  );
}
