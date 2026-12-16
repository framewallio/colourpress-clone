import { getPersonalisationFonts } from "@/lib/font-catalogue";
import { fontNamesEqual, isSouthKoreaSerif, resolvePersonalisationFont } from "@/config/fonts";
import Product from "@/models/Product";
import AddOn from "@/models/AddOn";
import Coupon from "@/models/Coupon";
import BindingPricingSettings from "@/models/BindingPricingSettings";
import "@/models/Category";
import CoverDesign from "@/models/CoverDesign";
import "@/models/AddOn";
import { FULFILMENT } from "@/config/pricing";
import { SOLID_COVER_ID } from "@/config/solid-covers";
import { CheckoutError, minorUnits } from "./payment-core.js";
import { customerDesignExists } from "./cloudinary-upload.js";
import { hasCentreLetter, centreLetterPreview } from "./triumph-card.js";
import { mockupSnapshot } from "./order-mockup.js";
import { paperUpgradePrice, textPersonalisationPrice } from "./customisation-pricing.js";
import { isInitialsOnly } from "./personalisation-text.js";
import { isPremiumCategory } from "./product-category.js";
import { personalisationLength, personalisationLimit } from "./personalisation-text.js";
import { allowsBindingAddon } from "./binding-addons.js";
import { ORDER_ADDON_SLUGS, withGiftWrap } from "./checkout-addons.js";
import { calculateCouponDiscount, validateCouponCode } from "./coupon.js";
import { releaseCouponIfStale } from "./coupon-lifecycle.js";
import { BINDING_PRICING_KEY, bindingPricingFor } from "./binding-pricing.js";
import { calculateBulkDiscountMinor, stockVariationKey } from "./bulk-discount.js";

const fail = (message) => { throw new CheckoutError(message); };
function designUrl(url, slug, owner) {
  if (!url) return "";
  try {
    const cloud = new URL((process.env.CLOUDINARY_URI || "").replace(/^CLOUDINARY_URL=/, "")).hostname;
    const asset = new URL(url);
    const path = `/${cloud}/raw/upload/`;
    const id = decodeURIComponent(asset.pathname.slice(path.length).replace(/^v\d+\//, ""));
    if (asset.protocol !== "https:" || asset.host !== "res.cloudinary.com" || !asset.pathname.startsWith(path) ||
      !id.startsWith(`colourpress/files/customer-designs/${slug}/${owner}/`) || !/\/[^/]+\.(pdf|png)$/i.test(id) || asset.search) throw new Error();
    return asset.toString();
  } catch { fail("Please upload your cover PDF or PNG again in this browser before ordering."); }
}
export async function priceCheckout(body, owner, { allowPricingReview = false, couponOrderId = "" } = {}) {
  const couponCode = validateCouponCode(body.couponCode);
  const [products, giftWrap, bindingPricingSettings] = await Promise.all([
    Product.find({ slug: { $in: [...new Set(body.items.map((item) => item.productSlug))] }, isActive: true, quoteOnly: { $ne: true } })
    .populate("category", "isActive slug")
    .populate({ path: "customisation.coverDesigns", match: { isActive: true } })
    .populate({ path: "addOns", match: { isActive: true } }).lean(),
    AddOn.findOne({ slug: "gift-wrap", isActive: true }).lean(),
    BindingPricingSettings.findOne({ key: BINDING_PRICING_KEY }).lean(),
  ]);
  const bindingPricing = bindingPricingFor(bindingPricingSettings);
  const activeBindings = bindingPricing.bindings.filter((option) => option.active);
  const activeSpiralColours = bindingPricing.spiralColours.filter((option) => option.active);
  const bandColours = bindingPricing.bandColours;
  const ribbonColours = bindingPricing.ribbonColours;
  const solidCoverColours = bindingPricing.solidCoverColours;
  const printedLetteringColours = bindingPricing.printedLetteringColours;
  const bySlug = new Map(products.map((product) => [product.slug, product]));
  for (const product of products) product.addOns = withGiftWrap(product.addOns || [], giftWrap, product.type);
  const collectionCovers = await CoverDesign.find({ isActive: true }).lean();
  for (const product of products) {
    // Preserve explicit product cover selections. The shared catalogue is a
    // compatibility fallback for older products that have no saved selection.
    if (!(product.customisation.coverDesigns || []).length && !product.customisation.initialsOnly) product.customisation.coverDesigns = collectionCovers;
  }
  const verified = new Set();
  for (const item of body.items) {
    if (!item.designFileUrl || verified.has(item.designFileUrl)) continue;
    const url = designUrl(item.designFileUrl, item.productSlug, owner);
    if (!await customerDesignExists(url)) fail("Your cover design is missing or too large. Please upload it again.");
    verified.add(url);
  }
  // Order-level extras (such as gift wrap) are catalogue add-ons, not tied to
  // whichever products happen to be in the cart. Validate their current price
  // and availability from MongoDB just like item-level add-ons.
  const orderAllowed = new Map((await AddOn.find({
    slug: { $in: body.orderAddOnSlugs }, isActive: true, showAtCheckout: true,
  }).lean()).map((addon) => [addon.slug, addon]));
  const fonts = body.items.some(item => item.personalisation.name || item.personalisation.initials) ? await getPersonalisationFonts() : [];
  const items = body.items.map((item) => {
    const product = bySlug.get(item.productSlug);
    const reviewOrder = (body.paymentMethod === "whatsapp" || allowPricingReview) && product?.tags?.includes("pricing-review") && product?.tags?.includes("client-2027");
    if (product?.tags?.includes("pricing-review") && !reviewOrder) fail("Prices are awaiting confirmation. Please contact Colour Press before ordering.");
    if (!product || (product.acceptingOrders === false && !reviewOrder) || !product.category?.isActive) fail("A product is no longer available. Please refresh your bag.");
    const s = item.selection;
    if (product.tags?.includes("client-2027") && !s.optionsConfirmed) fail("Please customise this product and confirm its cover, binding and finish before checkout.");
    const custom = product.customisation || {};
    const premiumProduct = isPremiumCategory(product.category?.slug);
    const configuredLetteringMethods = Array.isArray(custom.letteringMethods) ? custom.letteringMethods : [];
    const letteringMethods = configuredLetteringMethods;
    const colourOnly = Boolean(premiumProduct || custom.initialsOnly && letteringMethods.length);
    if (colourOnly) {
      if (item.designFileUrl || item.designFileName) fail("This product does not accept customer cover uploads.");
      if ([s.layout, s.coverType, s.cover, s.colour, s.solidColour, s.binding, s.spiralColour, s.pages, s.paper, s.finish].some(Boolean)) {
        fail("This product only accepts a colour choice and personalisation.");
      }
      if (!isPremiumCategory(product.category?.slug) && item.addOnSlugs?.length) fail("This product only accepts a colour choice and personalisation.");
    }
    // Colour-only products (such as Premium) deliberately hide the standard
    // layout, cover, binding, page, paper and finish choices in the UI. Their
    // catalogue records may still contain legacy values for those fields, so
    // do not validate or charge choices the customer was never offered.
    if (!colourOnly) {
      for (const [key, field] of [["paper", "paperOptions"], ["finish", "finishOptions"]]) {
        if ((product[field] || []).length ? !product[field].includes(s[key]) : Boolean(s[key])) fail(`Choose an available ${key} option.`);
      }
    }
    const layout = colourOnly ? null : product.layouts.find((row) => row.value === s.layout);
    if (!colourOnly && product.layouts.length && !layout) fail(`Choose a valid layout for ${product.name}.`);
    if (!colourOnly && !product.layouts.length && s.layout && s.layout !== "default") fail("Invalid layout.");
    if (!colourOnly && product.coverTypes.length && !product.coverTypes.includes(s.coverType)) fail("Choose a valid cover type.");
    if (!colourOnly && !product.coverTypes.length && s.coverType) fail("This cover type is no longer available. Please refresh your bag.");
    const requestedBinding = String(s.binding || "").trim().toLowerCase();
    const bindingOption = colourOnly || !product.bindings.length ? null : activeBindings.find((option) => product.bindings.includes(option.value) && (option.value === requestedBinding || option.label.toLowerCase() === requestedBinding || `${s.coverType} ${option.label}`.toLowerCase() === requestedBinding));
    const binding = bindingOption?.value;
    if (!colourOnly && product.bindings.length && !product.bindings.includes(binding)) fail("Choose a valid binding.");
    if (!colourOnly && !product.bindings.length && s.binding) fail("This binding is no longer available. Please refresh your bag.");
    if (!colourOnly && binding === "spiral" && (!product.spiralColours.includes(s.spiralColour) || !activeSpiralColours.some((colour) => colour.value === s.spiralColour))) fail("Choose an available spiral colour.");
    const optionKey = (value) => String(value || "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    const bandColour = s.bandColour ? bandColours.find((row) => (row.value === s.bandColour || row.label === s.bandColour || row.value === optionKey(s.bandColour)) && row.active) : null;
    const ribbonColour = s.ribbonColour ? ribbonColours.find((row) => (row.value === s.ribbonColour || row.label === s.ribbonColour || row.value === optionKey(s.ribbonColour)) && row.active) : null;
    if ((s.bandColour && !bandColour) || (s.ribbonColour && !ribbonColour)) fail("A book band or ribbon colour is no longer available. Please refresh your bag.");
    if (binding !== "spiral" && s.spiralColour) fail("Spiral colour requires spiral binding.");
    const selectedLayoutPrice = layout ? Number(layout[`${s.coverType}Price`]) : 0;
    let unit = minorUnits(selectedLayoutPrice > 0 ? selectedLayoutPrice : product.basePrice);
    const addOns = [];
    const addCharge = (name, price) => { const cents = minorUnits(price || 0); unit += cents; return { name, price: cents / 100 }; };
    const optionSelections = [];
    const submittedOptions = s.optionSelections || {};
    const allowedGroupKeys = new Set((product.optionGroups || []).map((group) => group.key));
    if (Object.keys(submittedOptions).some((key) => !allowedGroupKeys.has(key))) fail("A product choice is no longer available. Please refresh your bag.");
    for (const group of product.optionGroups || []) {
      const requested = submittedOptions[group.key] || [];
      const available = (group.options || []).filter((option) => option.isActive !== false);
      if (!Array.isArray(requested) || (group.required && !requested.length) || (group.selectionMode === "single" && requested.length > 1)) fail(`Choose an available ${group.name} option.`);
      if (new Set(requested).size !== requested.length) fail(`Choose each ${group.name} option only once.`);
      const choices = requested.map((key) => available.find((option) => option.key === key));
      if (choices.some((option) => !option)) fail(`A ${group.name} option is no longer available. Please refresh your bag.`);
      for (const choice of choices) {
        if (choice.tracksStock && Number(choice.stockQuantity) < item.quantity) fail(`${choice.name} does not have enough stock. Please reduce the quantity or choose another option.`);
        addCharge(`${group.name}: ${choice.name}`, choice.priceAdd);
      }
      if (choices.length) optionSelections.push({ groupKey: group.key, groupName: group.name, choices: choices.map((choice) => ({ key: choice.key, name: choice.name, priceAdd: Number(choice.priceAdd) || 0, tracksStock: Boolean(choice.tracksStock) })) });
    }
    if (!colourOnly && bindingOption?.surcharge > 0) addOns.push(addCharge(binding === "spiral" ? "Spiral binding surcharge" : `${bindingOption.label} surcharge`, bindingOption.surcharge));
    const allowed = new Map(product.addOns.map((addon) => [addon.slug, addon]));
    const chosen = new Set(item.addOnSlugs);
    if (chosen.has("book-band") && !bandColour) fail("Choose an available book band colour.");
    if (chosen.has("book-ribbon") && !ribbonColour) fail("Choose an available book ribbon colour.");
    if ([...chosen].some((slug) => !allowsBindingAddon({ slug }, binding))) fail("Book ribbons are only available with hardbound or perfect-bound books. Please remove the ribbon or change your binding.");
    // Lettering finish determines foiling; stale bag add-ons cannot charge print.
    chosen.delete("custom-foiling");
    // Paper is selected as a product option; do not also charge a legacy add-on.
    if (!colourOnly && product.paperOptions?.length) {
      chosen.delete("off-white-pages");
      const paperPrice = paperUpgradePrice(s.paper, product.addOns);
      if (paperPrice) addOns.push(addCharge("Premium off-white pages", paperPrice));
    }
    const p = item.personalisation;
    const letteringMethod = String(p.letteringMethod || "").trim();
    const requestedCentreLetter = custom.coverDesigns?.some(design => (design.name === s.cover || String(design._id) === s.cover) && hasCentreLetter(design)) && !item.designFileUrl && s.cover !== SOLID_COVER_ID;
    const personalText = [p.name, p.initials].filter(Boolean).join(" ");
    if (custom.initialsOnly && p.name) fail("This product accepts initials only.");
    if (custom.initialsOnly && p.initials && !isInitialsOnly(p.initials)) fail("Enter initials only, not a name or other text.");
    if (letteringMethod && !letteringMethods.includes(letteringMethod)) fail("Choose an available lettering method.");
    if (personalText && letteringMethods.length && !letteringMethod) fail("Choose an available lettering method for your initials.");
    const selectedFont = resolvePersonalisationFont(fonts, p);
    const configuredFontIds = Array.isArray(custom.fontIds) ? custom.fontIds : [];
    const selectedFontAllowed = Boolean(selectedFont) && (!configuredFontIds.length || configuredFontIds.includes(selectedFont.id) || fonts.some((font) => configuredFontIds.includes(font.id) && fontNamesEqual(font.name, selectedFont.name)));
    const requestedFoil = letteringMethods.length
      ? letteringMethod === "gold-foil" ? "Gold" : letteringMethod === "debossing" ? "Debossing" : ""
      : p.foil && p.foil !== "None" ? p.foil : "";
    const foilKey = String(requestedFoil || "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    const printedFoil = printedLetteringColours.find((row) => row.active && (row.value === requestedFoil || row.label === requestedFoil || row.value === foilKey));
    const foil = letteringMethods.length ? requestedFoil : printedFoil?.label || requestedFoil;
    const foilHex = letteringMethods.length && letteringMethod === "debossing" ? "" : printedFoil?.hex || (letteringMethod === "gold-foil" ? "#B08A3E" : "");
    if (foil && !personalText) fail("Enter a name or initial before choosing a lettering finish.");
    if (personalText || foil) {
      if (!custom.allowPersonalisation || personalisationLength(personalText) > personalisationLimit(product)) fail("This personalisation is not available for the product.");
      if (!selectedFontAllowed) fail("Choose an available personalisation font.");
      if (!selectedFont || !["Top", "Bottom", "Right", ...(requestedCentreLetter ? ["Centre"] : [])].includes(p.placement)) fail("Choose a valid font and placement.");
      const placement = { Top: "top-centre", Bottom: "bottom-centre", Right: "bottom-right", Centre: "centre" }[p.placement];
      if (custom.placements?.length && p.placement !== "Centre" && !custom.placements.includes(placement)) fail("This text placement is unavailable.");
      // Products with managed lettering methods (for example debossing) do
      // not use the separate printed-lettering colour catalogue. The method
      // was already validated above against this product's own data.
      if (!letteringMethods.length && foil && !printedFoil && !["Gold", "Silver", "Rose", "Rose gold", "Rose Gold", "Black", "White", "Designer’s Choice (Best Match)"].includes(foil)) fail("Choose an available lettering finish.");
      if (["Gold", "Silver", "Rose", "Rose gold", "Rose Gold"].includes(foil)) chosen.add("custom-foiling");
    }
    if (letteringMethods.length) chosen.delete("custom-foiling");
    for (const slug of chosen) {
      const addon = allowed.get(slug);
      if (!addon) fail(`An add-on is unavailable for ${product.name}.`);
      addOns.push(addCharge(addon.name, addon.price));
    }
    const personalPrice = minorUnits(textPersonalisationPrice(product, personalText));
    const letteringPrice = letteringMethods.length && personalText ? minorUnits(product.addOns.find((addon) => addon.slug === "custom-foiling")?.price || 0) : 0;
    unit += personalPrice + letteringPrice;
    const ownDesignUrl = designUrl(item.designFileUrl, product.slug, owner);
    let cover;
    let mockupImage = "";
    let mockupColour = "";
    let monogramCover = false;
    if (ownDesignUrl) {
      if (!custom.allowOwnDesign && !["planner", "notebook"].includes(product.type)) fail("This product does not accept an uploaded cover.");
      addOns.push(addCharge("Own cover design", custom.ownDesignPrice));
      cover = { name: "Customer cover design", thumbnail: "", priceAdd: 0 };
    } else if (s.cover === SOLID_COVER_ID) {
      const solidKey = s.solidColour || s.colour;
      const solid = solidCoverColours.find((row) => row.active && (row.value === solidKey || row.label === solidKey));
      if (!solid) fail("Choose an available solid cover colour.");
      cover = { name: "Solid colour", thumbnail: "", priceAdd: 0 };
      mockupColour = solid.hex;
    } else if (!colourOnly && custom.coverDesigns?.length) {
      const design = custom.coverDesigns.find((row) => row.name === s.cover || String(row._id) === s.cover);
      if (!design) fail("Choose an available cover design.");
      monogramCover = hasCentreLetter(design);
      mockupImage = monogramCover ? centreLetterPreview(design) : design.image?.url || design.thumbnail || "";
      mockupColour = design.colours?.find(colour => colour.name === s.colour)?.hex || "";
      if (monogramCover && p.initials && personalisationLength(p.initials) !== 1) fail("Choose one character for the centre of this cover.");
      if (monogramCover && p.name) fail("This cover uses one centre letter instead of a name.");
      if (monogramCover && p.initials && p.placement !== "Centre") fail("The letter must be placed at the centre of this cover.");
      if (monogramCover && p.initials && !fonts.some(isSouthKoreaSerif)) fail("The centre-letter font is unavailable. Please contact us before ordering.");
      const charge = addCharge(design.name, design.priceAdd);
      cover = { name: design.name, thumbnail: design.image?.url || design.thumbnail, priceAdd: charge.price };
      if (s.colour && (!design.allowsColour || !design.colours.some((colour) => colour.name === s.colour))) fail("Choose an available cover colour.");
    } else if (!colourOnly && (s.cover || s.colour)) fail("This cover choice is no longer available.");
    const centreFont = monogramCover && p.initials ? fonts.find(isSouthKoreaSerif) : null;
    const orderFont = centreFont && !p.name ? centreFont : selectedFont;
    let innerPages;
    if (!colourOnly && product.innerPages.length) {
      const page = product.innerPages.find((row) => [row.value, row.label].includes(s.pages));
      if (!page) fail("Choose an available inner page style.");
      innerPages = { label: page.label, priceAdd: addCharge(page.label, page.priceAdd).price };
    } else if (!colourOnly && s.pages) fail("This page style is unavailable.");
    return {
      product: product._id, productCode: product.slug, name: product.name, image: product.images?.[0]?.url || "",
      layout: layout ? { label: layout.label, priceAdd: 0 } : undefined, coverType: s.coverType || undefined,
      binding, bindingLabel: bindingOption?.label, spiralColour: binding === "spiral" ? s.spiralColour : undefined,
      spiralColourLabel: binding === "spiral" ? activeSpiralColours.find((colour) => colour.value === s.spiralColour)?.label : undefined, innerPages, cover,
      paper: s.paper || undefined, finish: s.finish || undefined,
      ...(optionSelections.length ? { optionSelections } : {}),
      ...(!ownDesignUrl ? { mockup: mockupSnapshot({ designImage: mockupImage, colourHex: mockupColour, centre: monogramCover, accessorySlugs: [...chosen], bandColourHex: bandColour?.hex, ribbonColourHex: ribbonColour?.hex }) } : {}),
      colour: s.cover === SOLID_COVER_ID ? { name: solidCoverColours.find((row) => row.value === (s.solidColour || s.colour) || row.label === (s.solidColour || s.colour))?.label || s.colour, hex: mockupColour } : s.colour ? { name: s.colour } : undefined, ownDesignUrl, designFileName: ownDesignUrl ? item.designFileName : "",
      note: [item.note, monogramCover && p.initials ? `Centre character: ${p.initials} (South Korea Serif)` : ""].filter(Boolean).join(" · "), personalisation: { text: personalText, font: personalText ? orderFont.name : "", fontId: personalText ? orderFont.id : "", fontUrl: personalText ? orderFont.fileUrl : "", placement: personalText ? centreFont && !p.name ? "Centre" : p.placement : "", foil, foilHex, letteringMethod: personalText ? letteringMethod : "", price: (personalPrice + letteringPrice) / 100 },
      quantity: item.quantity, unitPrice: unit / 100, unitMinor: unit, lineMinor: unit * item.quantity, lineTotal: unit * item.quantity / 100, addOns,
    };
  });
  const itemGiftWrap = items.some(item => item.addOns.some(addon => addon.name === giftWrap?.name));
  const orderAddOns = body.orderAddOnSlugs.filter(slug => slug !== "gift-wrap" || !itemGiftWrap).map((slug) => {
    const addon = orderAllowed.get(slug);
    if (!addon || !ORDER_ADDON_SLUGS.includes(slug)) fail("Gift wrap is currently unavailable. Remove it and try again, or contact us for help.");
    return { name: addon.name, price: minorUnits(addon.price) / 100 };
  });
  const subtotalMinor = items.reduce((sum, item) => sum + item.lineMinor, 0);
  const bulkDiscountMinor = calculateBulkDiscountMinor(items.map((item) => ({
    variationKey: stockVariationKey(item.productCode, item.optionSelections || []),
    quantity: item.quantity,
    unitMinor: item.unitMinor,
  })));
  const feeMinor = minorUnits(FULFILMENT[body.fulfilment.method].fee);
  let couponDoc = null;
  if (couponCode) {
    const candidate = await Coupon.findOne({ $or: [{ normalizedCode: couponCode }, { code: couponCode }] }).select("_id").lean();
    if (candidate) await releaseCouponIfStale(Coupon, candidate._id);
    couponDoc = await Coupon.findOne({ $or: [{ normalizedCode: couponCode }, { code: couponCode }] }).lean();
  }
  const coupon = couponCode ? calculateCouponDiscount(couponDoc, subtotalMinor, new Date(), { orderId: couponOrderId }) : null;
  if (coupon && bulkDiscountMinor > 0) fail("A promo code cannot be combined with the 10% quantity discount. Remove the promo code to keep the quantity discount.");
  const discountMinor = coupon?.discountAmountMinor || 0;
  const totalMinor = subtotalMinor + feeMinor + orderAddOns.reduce((sum, addon) => sum + minorUnits(addon.price), 0) - discountMinor - bulkDiscountMinor;
  if (!Number.isSafeInteger(totalMinor) || totalMinor <= 0) fail("The order amount is invalid.");
  return { items, orderAddOns, subtotalMinor, feeMinor, discountMinor, bulkDiscountMinor, ...(coupon ? { coupon } : {}), totalMinor };
}
