import { ADD_ONS, DELIVERY_AREAS } from "../config/pricing.js";
import { products } from "../data/products.js";
import { combineOrderNotes, NOTE_LIMIT } from "./order-notes.js";

export const CHECKOUT_FIELD_RULES = {
  firstName: { required: true, maxLength: 80 },
  lastName: { required: true, maxLength: 80 },
  phone: { required: true, type: "tel", inputMode: "tel", maxLength: 32, placeholder: "+94 77 123 4567", title: "Include the country code, for example +44 7700 900123" },
  email: { required: true, type: "email", inputMode: "email", maxLength: 254, autoCapitalize: "none", spellCheck: false },
  company: { maxLength: 120 },
  address: { required: true, maxLength: 240 },
  city: { required: true, maxLength: 100 },
  district: { required: true, maxLength: 100 },
  postal: { required: true, inputMode: "numeric", maxLength: 5, pattern: "[0-9]{5}" },
  billAddress: { required: true, maxLength: 240 },
  billCity: { required: true, maxLength: 100 },
  billDistrict: { required: true, maxLength: 100 },
  billPostal: { required: true, inputMode: "numeric", maxLength: 5, pattern: "[0-9]{5}" },
  giftMessage: { maxLength: 180 },
  notes: { maxLength: 500 },
  bagNotes: { maxLength: NOTE_LIMIT },
};

// Plain-text cleanup, not HTML sanitisation. Render these values as text, never HTML.
export function cleanCheckoutText(value, multiline = false) {
  if (typeof value !== "string") return "";
  const text = value.normalize("NFC").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "");
  return (multiline ? text.replace(/\r\n?/g, "\n") : text.replace(/\s+/g, " ")).trim();
}

export function normalizeCheckoutPhone(value) {
  const text = cleanCheckoutText(value);
  const compact = text.replace(/[\s().-]/g, "");
  if (/^(?:\+94|0094|94|0)?7\d{8}$/.test(compact)) return `+94${compact.slice(-9)}`;
  const international = compact.startsWith("00") ? `+${compact.slice(2)}` : compact;
  if (/^\+?[1-9]\d{6,14}$/.test(international)) return international.startsWith("+") ? international : `+${international}`;
  return text;
}

export function sanitizeCheckoutField(key, value) {
  if (key === "phone") return normalizeCheckoutPhone(value);
  const text = cleanCheckoutText(value, key === "notes" || key === "bagNotes" || key === "giftMessage");
  if (key !== "email") return text;
  const at = text.lastIndexOf("@");
  return at < 0 ? text : `${text.slice(0, at)}@${text.slice(at + 1).toLowerCase()}`;
}

export function sanitizeCheckoutForm(input = {}) {
  const form = Object.fromEntries(Object.keys(CHECKOUT_FIELD_RULES).map((key) => [key, sanitizeCheckoutField(key, input?.[key])]));
  form.area = cleanCheckoutText(input?.area);
  for (const key of ["showCompany", "showNotes", "gift", "billingDifferent", "needsWithinThreeDays"]) form[key] = input?.[key] === true;
  return form;
}

function validEmail(value) {
  const parts = value.split("@");
  if (parts.length !== 2) return false;
  const [local, domain] = parts;
  if (!local || local.length > 64 || local.startsWith(".") || local.endsWith(".") || local.includes("..")) return false;
  if (!/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+$/i.test(local)) return false;
  const labels = domain.split(".");
  return labels.length > 1 && labels.every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label));
}

export function validateCheckoutForm(input) {
  const form = sanitizeCheckoutForm(input);
  const errors = {};
  for (const key of ["firstName", "lastName"]) {
    if (!form[key] || !/\p{L}/u.test(form[key])) errors[key] = `Add a valid ${key === "firstName" ? "first" : "last"} name`;
  }
  if (!/^\+[1-9]\d{6,14}$/.test(form.phone)) errors.phone = "Enter a valid phone number with its country code, such as +44 7700 900123";
  if (!validEmail(form.email)) errors.email = "Add a valid email address";
  if (form.area !== "pickup" && !DELIVERY_AREAS.some((area) => area.id === form.area)) errors.area = "Choose a delivery method";
  if (form.area !== "pickup") {
    for (const key of ["address", "city", "district"]) if (!form[key]) errors[key] = `Add a delivery ${key}`;
    if (!/^\d{5}$/.test(form.postal)) errors.postal = "Add a 5 digit postal code";
  }
  if (form.billingDifferent) {
    for (const key of ["billAddress", "billCity", "billDistrict"]) if (!form[key]) errors[key] = "Add your billing address details";
    if (!/^\d{5}$/.test(form.billPostal)) errors.billPostal = "Add a 5 digit billing postal code";
  }
  for (const [key, rule] of Object.entries(CHECKOUT_FIELD_RULES)) {
    if ((!form.showCompany && key === "company") || (!form.showNotes && key === "notes") || (!form.gift && key === "giftMessage")) continue;
    if ((form.area === "pickup" && ["address", "city", "district", "postal"].includes(key)) || (!form.billingDifferent && key.startsWith("bill"))) continue;
    if (form[key].length > rule.maxLength) errors[key] = `Keep this to ${rule.maxLength} characters or fewer`;
  }
  return errors;
}

// Frontend contract for the future POST /api/orders/create endpoint.
// Deliberately excludes prices, totals, payment status and card details.
export function buildCheckoutPayload({ items, orderAddons = [], form: input, validateCustomer = true, couponCode = "" }) {
  const form = sanitizeCheckoutForm(input);
  const errors = validateCustomer ? validateCheckoutForm(form) : {};
  const lines = [];
  if (!Array.isArray(items) || !items.length || items.length > 50) errors.items = "Your bag must contain between 1 and 50 items";
  const addOnSlug = (row, product) => ADD_ONS.find((addon) => addon.slug === row?.slug || addon.name === row?.name)?.slug
    || product?.addons?.find((addon) => addon.slug === row?.slug || addon.name === row?.name || addon.id === row?.id)?.slug;
  for (const item of Array.isArray(items) ? items : []) {
    const key = typeof item?.key === "string" ? item.key : "";
    const product = products.filter((row) => row.isActive !== false && (key === row.slug || key.startsWith(`${row.slug}|`) || key.startsWith(`${row.slug}-`)))
      .sort((a, b) => b.slug.length - a.slug.length)[0] || item?.checkoutProduct;
    if (!product || !Number.isInteger(item?.qty) || item.qty < 1 || item.qty > 20) {
      errors.items = "Check the quantity for each item in your bag. Choose a whole number from 1 to 20, then try again.";
      continue;
    }
    const config = item.config && typeof item.config === "object" ? item.config : {};
    if (product.clientCatalogue && config.optionsConfirmed !== true) errors.items = "Please edit this planner in your bag and confirm its cover, binding and finish before checkout";
    const text = (value) => cleanCheckoutText(value);
    const names = Array.isArray(config.addons) ? config.addons : [];
    const extras = Array.isArray(item.lineAddons) ? item.lineAddons : [];
    const addonRows = [...names.map((name) => ({ name })), ...extras];
    const addOns = addonRows.map((row) => addOnSlug(row, product));
    const unknownAddonIndex = addOns.findIndex((slug) => !slug);
    if (unknownAddonIndex !== -1) {
      const row = addonRows[unknownAddonIndex];
      const name = String(row?.name || row?.slug || "This extra").replace(/[-_]+/g, " ").trim();
      errors.items = `${name} is no longer available for ${product.name}. Please remove this item from your bag and add it again without ${name}.`;
    }
    const selection = {
      layout: text(config.layout), coverType: text(config.coverType),
      optionsConfirmed: config.optionsConfirmed === true,
      ...(config.paper ? { paper: text(config.paper) } : {}),
      ...(config.finish ? { finish: text(config.finish) } : {}),
      cover: text(config.coverId || config.cover), colour: text(config.colour), solidColour: text(config.solidColour), binding: text(config.binding), spiralColour: text(config.spiralColour),
      bandColour: text(config.bandColour), ribbonColour: text(config.ribbonColour),
      pages: text(config.pageId || config.pages),
      optionSelections: Object.fromEntries(Object.entries(config.optionSelections || {}).map(([groupKey, values]) => [text(groupKey), Array.isArray(values) ? values.map(text) : []])),
    };
    const personalisation = {
      name: text(config.name), initials: text(config.initials), font: text(config.font), fontId: text(config.fontId),
      placement: text(config.place), foil: text(config.foil),
      ...(text(config.letteringMethod) ? { letteringMethod: text(config.letteringMethod) } : {}),
    };
    if (Object.values({ ...selection, ...personalisation }).some((value) => value.length > 240) || text(config.file).length > 240 || text(config.ownDesignUrl).length > 1000 || text(config.note).length > 500) {
      errors.items = "Some customisation details are too long. Edit the item in your bag and shorten the text or remove the uploaded file, then try again.";
    }
    const itemNote = [config.note, config.bandColour ? `Book band colour: ${config.bandColourLabel || config.bandColour}` : "", config.ribbonColour ? `Book ribbon colour: ${config.ribbonColourLabel || config.ribbonColour}` : ""].filter(Boolean).join(" · ");
    if (itemNote.length > 500) errors.items = "An item note is too long. Edit the item in your bag and shorten the note or colour details.";
    lines.push({
      productSlug: product.slug, quantity: item.qty, selection, personalisation,
      addOnSlugs: [...new Set(addOns.filter(Boolean))],
      designFileName: text(config.file), designFileUrl: text(config.ownDesignUrl), note: cleanCheckoutText(itemNote, true),
    });
  }
  const orderSlugs = (Array.isArray(orderAddons) ? orderAddons : []).map(addOnSlug);
  if (orderSlugs.some((slug) => !slug)) errors.orderAddons = "An order extra is no longer available. Remove it from your order extras and try again.";
  if (Object.keys(errors).length) return { errors, payload: null };
  return {
    errors: {},
    payload: {
      currency: "LKR", paymentMethod: "payhere",
      customer: { firstName: form.firstName || "Checkout", lastName: form.lastName || "Customer", email: form.email || "checkout@example.invalid", phone: form.phone || "+94771234567", company: form.showCompany ? form.company : "" },
      fulfilment: { method: form.area === "pickup" ? "pickup" : "delivery", areaId: form.area,
        address: form.area === "pickup" ? null : { line1: form.address || "Checkout quote", city: form.city || "Colombo", district: form.district || "Colombo", postalCode: form.postal || "00100", country: "LK" } },
      billingAddress: form.billingDifferent ? { line1: form.billAddress, city: form.billCity, district: form.billDistrict, postalCode: form.billPostal, country: "LK" } : null,
      gift: { isGift: form.gift, message: form.gift ? form.giftMessage : "" },
      note: combineOrderNotes(form.bagNotes, form.showNotes ? form.notes : ""), items: lines, orderAddOnSlugs: [...new Set(orderSlugs)],
      ...(couponCode ? { couponCode } : {}),
    },
  };
}
