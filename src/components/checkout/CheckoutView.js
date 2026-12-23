"use client";

import Image from "next/image";
import Link from "next/link";
import Script from "next/script";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { calcLineTotal, DELIVERY_AREAS, FULFILMENT } from "@/config/pricing";
import {
  CHECKOUT_FORM_KEY,
  deliveryChoice,
  EMPTY_FORM,
  estimateText,
  GIFT_LIMIT,
  itemAddons,
  lkr,
  optionLine,
  orderTotals,
  personalLine,
  productFor,
  readJson,
} from "@/lib/checkout";
import { availableCheckoutAddons, withoutItemGiftWrap } from "@/lib/checkout-addons";
import { site } from "@/lib/site";
import { buildCheckoutPayload, CHECKOUT_FIELD_RULES, sanitizeCheckoutField, sanitizeCheckoutForm } from "@/lib/checkout-inputs";
import CheckoutCustomisation from "./CheckoutCustomisation";
import { openPayHere } from "@/lib/payhere-browser";
import { formatDeliveryWindow } from "@/lib/delivery-dates";
import { WHATSAPP_ONLY_CHECKOUT } from "@/config/ordering";
import { BAG_NOTE_KEY } from "@/lib/order-notes";

const fieldClass =
  "w-full rounded-[8px] border border-[#E5E5E5] bg-white px-3 pt-2 pb-2 text-[15px] font-normal text-[#111] outline-none focus:border-[#CFCFCF]";

// Keep the existing PayHere flow available for the next launch stage.
const whatsappCheckout = WHATSAPP_ONLY_CHECKOUT;

function Field({ id, label, value, onChange, error, autoComplete, type = "text" }) {
  return (
    <div>
      <label htmlFor={id} className={`${fieldClass} block ${error ? "border-[#CFCFCF]" : ""}`}>
        <span className="block text-[13px] font-normal text-[#111]">{label}</span>
        <input
          {...CHECKOUT_FIELD_RULES[id]}
          id={id}
          name={id}
          type={CHECKOUT_FIELD_RULES[id]?.type || type}
          value={value}
          autoComplete={autoComplete}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          onChange={(event) => onChange(event.target.value)}
          onBlur={(event) => onChange(sanitizeCheckoutField(id, event.target.value))}
          className="mt-0.5 w-full bg-transparent text-[15px] font-normal text-[#111] outline-none"
        />
      </label>
      {error && <p id={`${id}-error`} className="mt-1 text-[13px] font-normal text-[#111]">{error}</p>}
    </div>
  );
}

function RadioRow({ name, checked, onChange, title, detail, note, price, disabled = false }) {
  return (
    <label aria-disabled={disabled || undefined} className={`flex min-h-[74px] items-center gap-3 rounded-[14px] border px-5 py-3 ${disabled ? "cursor-not-allowed border-transparent bg-[#f3f3f3]" : `cursor-pointer bg-white ${checked ? "border-[#111]" : "border-[#dedede]"}`}`}>
      <input type="radio" name={name} checked={checked} onChange={onChange} disabled={disabled} className="size-4 shrink-0 accent-[#111] disabled:cursor-not-allowed disabled:opacity-45" />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className={`block text-[15px] font-medium leading-5 text-[#111] ${disabled ? "opacity-60" : ""}`}>{title}</span>
        {note && <span className="mt-0.5 block text-[12px] leading-4 text-red-600">{note}</span>}
        {!note && !price && detail && <span className={`mt-0.5 block text-[12px] leading-4 text-[#666] ${disabled ? "opacity-60" : ""}`}>{detail}</span>}
      </span>
      {price && <span className={`shrink-0 text-[14px] ${disabled ? "text-[#666]" : "font-medium text-[#111]"}`}>{price}</span>}
    </label>
  );
}

function PaymentMarks() {
  return <span className="inline-flex shrink-0 items-center gap-1.5" aria-label="Visa and Mastercard">
    <svg viewBox="0 0 34 22" role="img" aria-label="Visa" className="h-[22px] w-[34px] rounded-[4px] bg-white px-1 py-0.5">
      <path fill="#1A1F71" d="M12.9 15.9h-2.2l1.4-9h2.2l-1.4 9Zm8-8.8a5.7 5.7 0 0 0-2-.3c-2.2 0-3.7 1.2-3.7 2.8 0 1.2 1.1 1.9 2 2.3.9.4 1.2.7 1.2 1.1 0 .6-.7.9-1.3.9-.9 0-1.5-.1-2.3-.5l-.3-.2-.3 2c.5.2 1.5.4 2.6.4 2.4 0 3.9-1.2 3.9-2.9 0-1-.6-1.8-2-2.4-.9-.4-1.4-.7-1.4-1.1 0-.4.4-.8 1.4-.8.8 0 1.4.2 1.8.3l.2.1.3-1.8Zm3.6-.2h1.7l1.8 9h-2l-.3-1.4h-2.8l-.5 1.4h-2.3l3.2-7.8c.2-.7.7-1.2 1.2-1.2Zm-.9 5.8h1.8l-.7-3.4-.3.8-.8 2.6Z" />
      <path fill="#F7B600" d="m6.9 6.9 2.1 6.2.2 1.1c.9-2.2 1.7-4.6 2-7.3h2.2c-.5 3.3-1.8 6.5-3.8 9h-2L4.8 6.9h2.1Z" />
    </svg>
    <svg viewBox="0 0 34 22" role="img" aria-label="Mastercard" className="h-[22px] w-[34px] rounded-[4px] bg-white px-1 py-0.5">
      <circle cx="13" cy="11" r="7" fill="#EB001B" /><circle cx="21" cy="11" r="7" fill="#F79E1B" /><path fill="#FF5F00" d="M17 5.1a7 7 0 0 1 0 11.8 7 7 0 0 1 0-11.8Z" />
    </svg>
  </span>;
}

function PaymentButton({ children, onClick, disabled, className = "" }) {
  return <button type="button" onClick={onClick} disabled={disabled} aria-busy={disabled} className={`flex items-center justify-center gap-3 rounded-full bg-[#111] px-4 text-[15px] font-medium text-white transition-colors hover:bg-[#292929] disabled:cursor-wait disabled:opacity-65 ${className}`}>
    <span>{children}</span>{!whatsappCheckout && <PaymentMarks />}
  </button>;
}

function DeliveryNotice({ items, areaId, deliveryEstimate, className = "" }) {
  return <div className={`flex items-center gap-3 rounded-xl border border-[#e8e8e8] bg-[#fafaf9] px-4 py-4 text-[#111] ${className}`}>
    <div className="min-w-0 flex-1">
      <p className="text-[14px] font-medium">{areaId === "pickup" ? "Collection timeframe" : "Estimated delivery"}</p>
      <p className="mt-0.5 text-[14px] font-semibold leading-snug">{deliveryEstimate?.preorder ? formatDeliveryWindow(deliveryEstimate) : areaId === "pickup" ? estimateText(items, areaId) : deliveryEstimate ? formatDeliveryWindow(deliveryEstimate) : "Loading delivery estimate…"}</p>
      {deliveryEstimate && <p className="mt-1 text-[13px] leading-relaxed text-[#5f5b55]">{deliveryEstimate.preorder ? "This is a pre-order. Deliveries begin from the date shown; it is not a guaranteed arrival date." : "Expected within this window. Weekends and Colour Press non-working dates are excluded."}</p>}
    </div>
    <Image src="/images/animations/delivery-animation.gif" alt="" width={640} height={640} unoptimized className="size-16 shrink-0 object-contain sm:size-[72px]" />
  </div>;
}

function MobileOrderBar({ items, summaryRef, onOpen }) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const summary = summaryRef.current;
    if (!summary) return;
    const observer = new IntersectionObserver(([entry]) => {
      setVisible(!entry.isIntersecting && entry.boundingClientRect.bottom <= 0);
    });
    observer.observe(summary);
    return () => observer.disconnect();
  }, [summaryRef]);

  if (!visible) return null;
  return <nav aria-label="Products in your order" className="fixed inset-x-0 top-0 z-40 border-b border-[#E5E5E5] bg-white/95 shadow-[0_3px_12px_#00000008] backdrop-blur-sm md:hidden">
    <div className="flex gap-3 overflow-x-auto px-4 py-3">
      {items.map((item, index) => <button key={item.key || index} type="button" onClick={onOpen} aria-label={`View order summary for ${item.title}`} className={`flex shrink-0 items-center gap-3 rounded-lg bg-neutral-50 px-3 py-2 text-left ${items.length > 1 ? "w-[min(80vw,320px)]" : "w-full"}`}>
        <span className="size-10 shrink-0 overflow-hidden rounded bg-[#E7E1D6]">{item.img && <Image src={item.img} alt="" width={40} height={40} className="size-10 object-cover" />}</span>
        <span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-medium">{item.title}</span><span className="mt-0.5 block text-[12px] text-[#707070]">Qty {item.qty}{items.length > 1 ? ` · ${index + 1} of ${items.length} products` : ""}</span></span>
        <span className="shrink-0 whitespace-nowrap text-[13px] tabular-nums tracking-normal">{lkr(calcLineTotal(item))}</span>
      </button>)}
    </div>
  </nav>;
}

function Summary({ items, checkoutAddons, addonsUnavailable, orderAddons, areaId, deliveryEstimate, onQty, onRemove, onAddSuggest, onRemoveAddon, onEdit, editingLocked, previewLimit = Infinity, couponCode, onCouponCodeChange, onApplyCoupon, onRemoveCoupon, coupon, couponBusy, couponError, couponNotice }) {
  const [showAll, setShowAll] = useState(false);
  const totals = orderTotals(items, orderAddons, areaId);
  const displayAddons = coupon?.orderAddOns || orderAddons;
  const area = deliveryChoice(areaId);
  const ideas = availableCheckoutAddons(checkoutAddons, orderAddons, items);
  return (
    <div>
      <h2 className="text-[18px] font-medium text-[#111]">Your order</h2>
      <p className="mt-1 text-[14px] font-normal text-[#111]">
        {items.reduce((sum, item) => sum + item.qty, 0)} items, made for you.
      </p>
      <ul className="mt-4 space-y-2 md:space-y-0 md:divide-y md:divide-[#E5E5E5]">
        {(showAll ? items : items.slice(0, previewLimit)).map((item, index) => (
          <li key={item.key || index} className="flex gap-3 rounded-lg bg-neutral-50 px-3 py-4 md:rounded-none md:bg-transparent md:px-0">
            <div className="relative size-14 shrink-0 overflow-hidden bg-[#E7E1D6]">
              {item.img && <Image src={item.img} alt="" width={56} height={56} className="size-14 object-cover" />}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-3">
                <p className="min-w-0 flex-1 font-montreal text-[14px] font-medium leading-snug text-[#111]">{item.title}</p>
                <p className="shrink-0 whitespace-nowrap font-montreal text-[14px] font-normal tabular-nums text-[#111]">{lkr(calcLineTotal(item))}</p>
              </div>
              {optionLine(item) && <p className="mt-1 text-[13px] font-normal text-[#111]">{optionLine(item)}</p>}
              {personalLine(item) && <p className="mt-1 text-[13px] font-normal text-[#111]">{personalLine(item)}</p>}
              {productFor(item) && <button type="button" disabled={editingLocked} onClick={() => onEdit(index)} className="mt-2 inline-flex min-h-7 items-center rounded-full bg-brand-teal/10 px-3 font-montreal text-[12px] text-brand-teal-dark transition-colors hover:bg-brand-teal/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-teal-dark disabled:opacity-40">Edit customisation</button>}
              {itemAddons(item).map((row) => (
                <p key={row.name} className="mt-1 text-[13px] font-normal text-[#111]">
                  {row.name} {lkr(row.price)}
                </p>
              ))}
              <div className="mt-2 flex items-center gap-3">
                <div className="flex items-center gap-2 text-[14px] text-[#111]">
                  <button type="button" aria-label={`Reduce ${item.title}`} onClick={() => onQty(index, -1)} className="size-6">
                    -
                  </button>
                  <span>{item.qty}</span>
                  <button type="button" aria-label={`Increase ${item.title}`} disabled={item.qty >= 20} onClick={() => onQty(index, 1)} className="size-6 disabled:cursor-not-allowed">
                    +
                  </button>
                </div>
                <button type="button" onClick={() => onRemove(index)} className="text-[13px] font-normal text-[#111] underline">
                  Remove
                </button>
              </div>
            </div>
          </li>
        ))}
      </ul>
      {items.length > previewLimit && <button type="button" aria-expanded={showAll} onClick={() => setShowAll((current) => !current)} className="mb-3 mt-2 min-h-8 text-[13px] text-[#626262] underline underline-offset-4">{showAll ? "Show less" : `Show more (${items.length - previewLimit})`}</button>}
      <div className="mt-2 space-y-2 border-t border-[#E5E5E5] pt-4 text-[14px] font-normal text-[#111]">
        <p className="flex justify-between text-[16px] font-medium">
          <span>Subtotal</span>
          <span>{lkr(coupon ? coupon.subtotalMinor / 100 : totals.subtotal)}</span>
        </p>
        {displayAddons.map((row) => (
          <p key={row.slug} className="flex justify-between">
            <span>{row.name}</span>
            <span className="flex items-center gap-3">
              {lkr(row.price)}
              <button type="button" onClick={() => onRemoveAddon(row.slug)} className="underline">
                Remove
              </button>
            </span>
          </p>
        ))}
        {!coupon && totals.bulkDiscount > 0 && <p className="flex justify-between text-green-800"><span>10% quantity discount</span><span>−{lkr(totals.bulkDiscount)}</span></p>}
        <div className="rounded-[10px] border border-[#EFEFEF] bg-[#FAFAFA] p-3.5">
          {coupon ? <div className="flex items-center justify-between gap-3"><div><p className="text-[13px] font-medium text-[#111]">Coupon applied</p><p className="mt-1 text-[13px] text-[#707070]">{coupon.coupon.code} · can be used once</p></div><button type="button" onClick={onRemoveCoupon} className="min-h-9 rounded-full border border-[#E5E5E5] bg-white px-3 text-[13px] text-[#444] transition-colors hover:bg-[#F5F5F5]">Remove</button></div> : <><p className="text-[13px] font-medium text-[#111]">Have a coupon?</p><p id={`checkout-coupon-help-${previewLimit === Infinity ? "mobile" : "desktop"}`} className="mt-1 text-[12px] leading-relaxed text-[#707070]">Enter your code. Each coupon can be redeemed once by one customer.</p><form onSubmit={onApplyCoupon} className="mt-3 flex gap-2"><label className="sr-only" htmlFor={`checkout-coupon-code-${previewLimit === Infinity ? "mobile" : "desktop"}`}>Coupon code</label><input id={`checkout-coupon-code-${previewLimit === Infinity ? "mobile" : "desktop"}`} aria-describedby={`checkout-coupon-help-${previewLimit === Infinity ? "mobile" : "desktop"}`} value={couponCode} maxLength={40} onChange={event => onCouponCodeChange(event.target.value.toUpperCase())} placeholder="Enter code" autoCapitalize="characters" className="min-h-10 min-w-0 flex-1 rounded-[8px] border border-[#E5E5E5] bg-white px-3 text-[14px] text-[#111] outline-none transition-colors placeholder:text-[#999] focus:border-[#CFCFCF]"/><button type="submit" disabled={couponBusy || !couponCode.trim()} className="min-h-10 rounded-full bg-[#111] px-4 text-[13px] font-medium text-white transition-colors hover:bg-[#292929] disabled:cursor-not-allowed disabled:opacity-45">{couponBusy ? "Checking…" : "Apply"}</button></form></>}
          {couponError && <p role="alert" className="mt-2 text-xs text-red-700">{couponError}</p>}{couponNotice && <p role="status" className="mt-2 text-xs text-neutral-600">{couponNotice}</p>}
        </div>
        {!coupon && totals.bulkDiscount > 0 && <p className="text-[12px] leading-relaxed text-[#707070]">Promo codes cannot be combined with this quantity discount.</p>}
        {coupon && <p className="flex justify-between text-green-800"><span>Coupon ({coupon.coupon.code})</span><span>−{lkr(coupon.discountMinor / 100)}</span></p>}
        <p className="flex justify-between">
          <span>Delivery{area ? `, ${area.label}` : ""}</span>
          <span>{coupon ? lkr(coupon.feeMinor / 100) : area ? lkr(area.fee) : "Select an area"}</span>
        </p>
        <p className="flex justify-between text-[16px] font-medium">
          <span>Total</span>
          <span>{lkr(coupon ? coupon.totalMinor / 100 : totals.total)}</span>
        </p>
      </div>
      <DeliveryNotice items={items} areaId={areaId} deliveryEstimate={deliveryEstimate} className="mt-5 hidden md:block" />
      {addonsUnavailable && <p role="status" className="mt-5 text-sm">Gift-wrap options could not load. Please refresh to try again.</p>}
      {ideas.length > 0 && (
        <div className="mt-5">
          <p className="text-[14px] font-medium text-[#111]">Add a finishing touch</p>
          <ul className="mt-2 space-y-2">
            {ideas.map((row) => (
              <li key={row.slug} className="flex items-center justify-between text-[14px] font-normal text-[#111]">
                <span>
                  {row.name} {lkr(row.price)}
                </span>
                <button type="button" onClick={() => onAddSuggest(row)} className="underline">
                  Add
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

const subscribe = (onStoreChange) => {
  window.addEventListener("storage", onStoreChange);
  return () => window.removeEventListener("storage", onStoreChange);
};

function clientSnapshot(buy) {
  const bag = buy ? readJson(sessionStorage, "cp-buy-now", []) : readJson(localStorage, "cp-bag", []);
  return JSON.stringify({
    items: Array.isArray(bag) ? bag : [],
    form: readJson(sessionStorage, CHECKOUT_FORM_KEY, null),
    addons: readJson(sessionStorage, "cp-checkout-addons", []),
  });
}

export default function CheckoutView({ checkoutAddons = [], addonsUnavailable = false, bandColourOptions = [], ribbonColourOptions = [], solidCoverColours = [], printedLetteringColours = [] }) {
  const router = useRouter();
  const params = useSearchParams();
  const buy = params.get("buy") === "1";
  const snapshot = useSyncExternalStore(subscribe, () => clientSnapshot(buy), () => null);
  if (!snapshot) {
    return (
      <div className="mx-auto min-h-screen max-w-[1040px] bg-white px-4 py-16">
        <div className="h-8 w-40 bg-[#F3F3F3]" />
        <div className="mt-8 h-64 bg-[#F7F7F7]" />
      </div>
    );
  }
  return <CheckoutForm
    buy={buy}
    initial={JSON.parse(snapshot)}
    router={router}
    checkoutAddons={checkoutAddons}
    addonsUnavailable={addonsUnavailable}
    bandColourOptions={bandColourOptions}
    ribbonColourOptions={ribbonColourOptions}
    solidCoverColours={solidCoverColours}
    printedLetteringColours={printedLetteringColours}
  />;
}

function CheckoutForm({ buy, initial, router, checkoutAddons, addonsUnavailable, bandColourOptions, ribbonColourOptions, solidCoverColours, printedLetteringColours }) {
  const [items, setItems] = useState(initial.items);
  const [form, setForm] = useState(() => sanitizeCheckoutForm({ ...EMPTY_FORM, ...(initial.form || {}), area: "pickup" }));
  const formRef = useRef(form);
  const [errors, setErrors] = useState({});
  const [payHereReady, setPayHereReady] = useState(false);
  const [summaryOpen, setSummaryOpen] = useState(true);
  const mobileSummary = useRef(null);
  const [selectedOrderAddons, setOrderAddons] = useState(Array.isArray(initial.addons) ? initial.addons : []);
  const [couponCode, setCouponCode] = useState("");
  const [coupon, setCoupon] = useState(null);
  const [couponBusy, setCouponBusy] = useState(false);
  const [couponError, setCouponError] = useState("");
  const [couponNotice, setCouponNotice] = useState("");
  const orderAddons = useMemo(() => withoutItemGiftWrap(selectedOrderAddons, items), [selectedOrderAddons, items]);
  const [submitting, setSubmitting] = useState(false);
  const [submissionMessage, setSubmissionMessage] = useState("");
  const [priceNotice, setPriceNotice] = useState("");
  const [createdOrderId, setCreatedOrderId] = useState("");
  const [previousOrder, setPreviousOrder] = useState(null);
  const [paymentNotice, setPaymentNotice] = useState("");
  const recoveryNotice = useRef(null);
  const [editingIndex, setEditingIndex] = useState(null);
  const [editNotice, setEditNotice] = useState("");
  const [deliveryEstimate, setDeliveryEstimate] = useState(null);
  const submissionLock = useRef(false);
  const submissionRequest = useRef(null);

  useEffect(() => {
    formRef.current = form;
  }, [form]);

  useEffect(() => {
    if (previousOrder || paymentNotice) {
      recoveryNotice.current?.focus({ preventScroll: true });
      recoveryNotice.current?.scrollIntoView({ block: "center", behavior: "smooth" });
    }
  }, [previousOrder, paymentNotice]);

  useEffect(() => {
    sessionStorage.setItem(CHECKOUT_FORM_KEY, JSON.stringify(form));
    sessionStorage.setItem("cp-checkout-addons", JSON.stringify(orderAddons));
    if (!buy) localStorage.setItem(BAG_NOTE_KEY, form.bagNotes);
  }, [form, orderAddons, buy]);

  useEffect(() => {
    let active = true;
    const refreshEstimate = () => fetch("/api/delivery-estimate", { cache: "no-store" }).then(async (response) => {
      const data = await response.json();
      if (active && response.ok) setDeliveryEstimate(data.estimate);
    }).catch(() => {});
    refreshEstimate();
    const timer = window.setInterval(refreshEstimate, 60_000);
    const onFocus = () => refreshEstimate();
    window.addEventListener("focus", onFocus);
    return () => { active = false; window.clearInterval(timer); window.removeEventListener("focus", onFocus); };
  }, []);

  const persist = (next) => {
    setItems(next);
    if (buy) sessionStorage.setItem("cp-buy-now", JSON.stringify(next));
    else {
      localStorage.setItem("cp-bag", JSON.stringify(next));
      window.dispatchEvent(new CustomEvent("bag:sync", { detail: next }));
    }
  };

  const saveCustomisation = (nextItem) => {
    if (submissionLock.current || editingIndex === null) return;
    // Give the edited configuration its own identity so a future add-to-bag
    // action cannot merge the old choices into this updated line.
    const product = productFor(nextItem);
    persist(items.map((item, index) => index === editingIndex ? {
      ...nextItem, key: `${product.slug}|edited|${crypto.randomUUID()}`,
    } : item));
    setEditingIndex(null);
    setEditNotice("Customisation saved. Your order total has been updated.");
    setSubmissionMessage("");
    setPriceNotice("");
  };

  const set = (key) => (value) => {
    setForm((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
    setSubmissionMessage("");
    setPriceNotice("");
  };
  const pickup = form.area === "pickup";
  const totals = orderTotals(items, orderAddons, form.area);
  const couponFingerprint = JSON.stringify([items, orderAddons, form.area]);
  const currentCoupon = coupon?.fingerprint === couponFingerprint ? coupon : null;

  const checkCoupon = useCallback(async (code, fingerprint = couponFingerprint, externalSignal) => {
    const controller = new AbortController();
    const abort = () => controller.abort();
    const timeout = window.setTimeout(abort, 10000);
    if (externalSignal?.aborted) abort();
    else externalSignal?.addEventListener("abort", abort, { once: true });
    try {
      const { payload, errors: quoteErrors } = buildCheckoutPayload({ items, orderAddons, form: formRef.current, validateCustomer: false, couponCode: code });
      if (Object.keys(quoteErrors).length || !payload) throw new Error(Object.values(quoteErrors)[0] || "Check your bag and try again.");
      payload.paymentMethod = "payhere";
      const session = await fetch("/api/checkout/session", { method: "POST", cache: "no-store", signal: controller.signal });
      if (!session.ok) throw new Error("Checkout is temporarily unavailable. Please try again shortly.");
      const response = await fetch("/api/coupons/validate", { method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store", body: JSON.stringify(payload), signal: controller.signal });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || "This promo code could not be applied.");
      return { ...data, fingerprint };
    } catch (error) {
      if (controller.signal.aborted && !externalSignal?.aborted) {
        throw new Error("The coupon check took too long. Please try again.");
      }
      throw error;
    } finally {
      window.clearTimeout(timeout);
      externalSignal?.removeEventListener("abort", abort);
    }
  }, [items, orderAddons, couponFingerprint]);

  const applyCoupon = async (event) => {
    event.preventDefault();
    const code = couponCode.trim().toUpperCase();
    if (!code) return;
    setCouponBusy(true); setCouponError(""); setCouponNotice(""); setCoupon(null);
    try { setCoupon(await checkCoupon(code)); setCouponCode(code); }
    catch (error) { setCouponError(error.message); }
    finally { setCouponBusy(false); }
  };

  useEffect(() => {
    if (!couponCode || !coupon || coupon.fingerprint === couponFingerprint) return;
    let active = true;
    let started = false;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      started = true;
      setCouponBusy(true); setCouponError(""); setCouponNotice("Checking your updated order…");
      try { const updated = await checkCoupon(couponCode, couponFingerprint, controller.signal); if (active) { setCoupon(updated); setCouponNotice(""); } }
      catch (error) { if (active) { setCoupon(null); setCouponError(error.message); setCouponNotice(""); } }
      finally { if (active) setCouponBusy(false); }
    }, 250);
    return () => {
      active = false;
      window.clearTimeout(timer);
      controller.abort();
      if (started) { setCouponBusy(false); setCouponNotice(""); }
    };
  }, [couponFingerprint, couponCode, coupon, checkCoupon]);

  const goErrors = (next) => {
    setErrors(next);
    const first = Object.keys(next)[0];
    if (!first) return;
    const field = first === "area" ? document.querySelector('input[name="delivery"]') : document.getElementById(first);
    field?.focus({ preventScroll: true });
    field?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  const pay = async (afterOrderId = "") => {
    if (submissionLock.current) return;
    if (typeof afterOrderId !== "string") afterOrderId = "";
    if (couponCode.trim() && !currentCoupon) {
      setSubmissionMessage(couponBusy ? "Your promo code is still being checked. Please wait and review the updated total." : "Apply or clear the promo code before continuing.");
      return;
    }
    if (!whatsappCheckout && (!payHereReady || !window.payhere?.startPayment)) {
      setSubmissionMessage("Secure payment is still loading. Please try again in a moment.");
      return;
    }
    const { payload, errors: next } = buildCheckoutPayload({ items, orderAddons, form, couponCode: currentCoupon ? couponCode : "" });
    if (whatsappCheckout && payload) { payload.paymentMethod = "whatsapp"; payload.acceptedTotalMinor = currentCoupon ? currentCoupon.totalMinor : Math.round(totals.total * 100); }
    if (Object.keys(next).length) {
      goErrors(next);
      return;
    }
    setForm(sanitizeCheckoutForm(form));
    setErrors({});
    submissionLock.current = true;
    setSubmitting(true);
    setSubmissionMessage("");
    setPriceNotice("");
    setPaymentNotice("");
    let orderIdForRecovery = "";
    let popupOpen = false;
    try {
      const body = JSON.stringify(payload);
      const session = await fetch("/api/checkout/session", { method: "POST" });
      if (!session.ok) throw new Error("Checkout is temporarily unavailable. Please try again shortly.");
      // Keep the same key when retrying the same order after a network error.
      if (afterOrderId) {
        submissionRequest.current = { body, key: crypto.randomUUID(), afterOrderId };
        sessionStorage.setItem("cp-checkout-request", JSON.stringify(submissionRequest.current));
      } else if (submissionRequest.current?.body !== body) {
        let previous;
        try { previous = JSON.parse(sessionStorage.getItem("cp-checkout-request") || "null"); } catch { /* No saved retry. */ }
        submissionRequest.current = previous?.body === body && typeof previous.key === "string" ? previous : { body, key: crypto.randomUUID() };
        sessionStorage.setItem("cp-checkout-request", JSON.stringify(submissionRequest.current));
      }
      // Your backend receives the validated checkout details at this endpoint.
      const response = await fetch("/api/orders/create", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": submissionRequest.current.key, ...(submissionRequest.current.afterOrderId ? { "New-Purchase-After": submissionRequest.current.afterOrderId } : {}) },
        body,
      });
      const data = await response.json().catch(() => null);
      if (response.status === 409 && data?.code === "PRICE_CHANGED" && data.quote?.items?.length === items.length) {
        persist(items.map((item, index) => ({
          ...item,
          unitPrice: data.quote.items[index].unitMinor / 100 - calcLineTotal({ ...item, unitPrice: 0, qty: 1 }),
        })));
        setOrderAddons(current => current.map(addon => ({ ...addon, price: data.quote.orderAddOns.find(row => row.name === addon.name)?.price ?? addon.price })));
        setPriceNotice("Your total has been updated. Please review it before confirming your order.");
        return;
      }
      if (response.status === 409 && data?.code === "PREVIOUS_PURCHASE") {
        setPreviousOrder(data.previousOrder);
        return;
      }
      if (!response.ok) {
        throw new Error(typeof data?.message === "string" ? data.message : "We could not submit your order. Please try again.");
      }
      // Expected backend response: { orderId: "CP..." }. Saving is not payment.
      if (typeof data?.orderId !== "string" || !data.orderId.trim()) {
        throw new Error("We could not read the order confirmation. Please contact us before trying again.");
      }
      orderIdForRecovery = data.orderId;
      if (data.channel === "whatsapp") {
        sessionStorage.setItem(`cp-checkout-bag:${data.orderId}`, JSON.stringify({ buyNow: buy, notesForm: { bagNotes: form.bagNotes, notes: form.notes, gift: form.gift, giftMessage: form.giftMessage }, lines: items.map(({ key, qty, config }) => ({ key, qty, config })) }));
        router.replace(`/checkout/confirmed?order=${encodeURIComponent(data.orderId)}&send=whatsapp`);
        return;
      }
      if (data.paymentStartedAt && data.paymentStatus !== "paid") {
        setPreviousOrder(data);
        return;
      }
      setPreviousOrder(null);
      if (data.paymentStatus !== "paid") sessionStorage.setItem(`cp-checkout-bag:${data.orderId}`, JSON.stringify({ buyNow: buy, notesForm: { bagNotes: form.bagNotes, notes: form.notes, gift: form.gift, giftMessage: form.giftMessage }, lines: items.map(({ key, qty, config }) => ({ key, qty, config })) }));
      setCreatedOrderId(data.orderId);
      const statusUrl = `/checkout/confirmed?order=${encodeURIComponent(data.orderId)}`;
      if (data.paymentStartedAt || data.paymentStatus !== "unpaid") {
        router.replace(statusUrl);
        return;
      }
      if (data.totalMinor !== (currentCoupon?.totalMinor ?? Math.round(totals.total * 100))) {
        sessionStorage.setItem(`cp-payment-note:${data.orderId}`, "Your order total has been updated to the latest catalogue price. Review the amount below before paying.");
        router.replace(`/checkout/payment?order=${encodeURIComponent(data.orderId)}`);
        return;
      }
      const paymentResponse = await fetch("/api/payments/payhere/start", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ orderId: data.orderId, acceptedTotalMinor: data.totalMinor, quoteVersion: data.quoteVersion }),
      });
      const payment = await paymentResponse.json().catch(() => null);
      if (paymentResponse.status === 409 && payment?.code === "PAYMENT_ALREADY_STARTED") {
        router.replace(payment.orderId ? `/checkout/confirmed?order=${encodeURIComponent(payment.orderId)}` : statusUrl);
        return;
      }
      if (!paymentResponse.ok) throw new Error(payment?.message || "Unable to open payment.");
      if (!["https://sandbox.payhere.lk/pay/checkout", "https://www.payhere.lk/pay/checkout"].includes(payment?.action)) throw new Error("Invalid payment destination.");
      const finish = (message) => {
        popupOpen = false;
        submissionLock.current = false;
        setSubmitting(false);
        if (message) try { sessionStorage.setItem(`cp-payment-note:${data.orderId}`, message); } catch { /* Status is still available. */ }
        router.push(statusUrl);
      };
      popupOpen = true;
      const dismiss = (message) => {
        popupOpen = false;
        submissionLock.current = false;
        setSubmitting(false);
        setPaymentNotice(message);
      };
      try { openPayHere(payment.fields, {
        onComplete: () => finish(),
        onDismiss: () => dismiss("Payment window closed. Your details are saved."),
        onError: () => dismiss("The payment window could not continue. Your details are saved. Check payment status before retrying."),
      }); } catch (error) { popupOpen = false; throw error; }
    } catch (error) {
      const message = error instanceof Error ? error.message : "We could not submit your order. Please try again.";
      if (orderIdForRecovery) {
        try { sessionStorage.setItem(`cp-payment-error:${orderIdForRecovery}`, message); } catch { /* Status remains accessible without storage. */ }
        setCreatedOrderId(orderIdForRecovery);
        setSubmissionMessage(message);
      } else setSubmissionMessage(message);
    } finally {
      if (!popupOpen) {
        submissionLock.current = false;
        setSubmitting(false);
      }
    }
  };

  if (!items.length) {
    return (
      <main className="grid min-h-screen place-items-center bg-white px-6 font-montreal text-[#111]">
        <div className="text-center">
          <p className="text-[18px] font-medium">Your bag is empty</p>
          <Link href="/shop" className="mt-4 inline-block text-[14px] underline">
            Back to shop
          </Link>
        </div>
      </main>
    );
  }

  const payLabel = whatsappCheckout ? submitting ? "Confirming your order…" : "Confirm Order & Send to WhatsApp" : submitting ? "Preparing secure payment…" : !payHereReady ? "Loading secure payment…" : `Pay ${lkr(currentCoupon ? currentCoupon.totalMinor / 100 : totals.total)}`;
  const checkoutError = submissionMessage || errors.items || errors.orderAddons;

  return (
    <main className="min-h-screen bg-white font-montreal text-[#111]">
      {!whatsappCheckout && <Script src="https://www.payhere.lk/lib/payhere-2.0.js" strategy="afterInteractive" onReady={() => setPayHereReady(true)} onError={() => setSubmissionMessage("Secure payment could not load. Please refresh and try again.")} />}
      <MobileOrderBar items={items} summaryRef={mobileSummary} onOpen={() => {
        setSummaryOpen(true);
        requestAnimationFrame(() => mobileSummary.current?.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" }));
      }} />
      <header className="flex items-center justify-between border-b border-[#EFEFEF] px-5 py-4 md:px-10">
        <Link href="/" className="text-[18px] font-medium">
          {site.shortName}
        </Link>
        <p className="text-[13px] font-medium uppercase">Secure checkout</p>
      </header>

      {(paymentNotice || previousOrder) && <section ref={recoveryNotice} tabIndex={-1} aria-label="Saved checkout" className="mx-auto my-5 max-w-[680px] rounded-lg border border-[#e5e5e5] bg-[#fafafa] p-5 text-sm outline-none">
        {previousOrder ? <>
          <p className="font-medium">You have a previous order for these products.</p>
          <p className="mt-2 leading-relaxed text-[#626262]">Order {previousOrder.orderReference || previousOrder.orderId}. Resume it to check or retry payment. Starting a new purchase creates a separate order; an earlier payment may still complete and you could be charged for both.</p>
          <div className="mt-4 flex flex-wrap gap-4"><Link href={`/checkout/payment?order=${encodeURIComponent(previousOrder.orderId)}`} className="underline underline-offset-4">Resume previous order</Link><button type="button" disabled={submitting} onClick={() => pay(previousOrder.orderId)} className="underline underline-offset-4 disabled:opacity-50">Start a new purchase</button><button type="button" onClick={() => setPreviousOrder(null)} className="text-[#626262] underline underline-offset-4">Continue editing</button></div>
        </> : <><p role="status">{paymentNotice}</p><div className="mt-3 flex gap-4"><Link href={`/checkout/payment?order=${encodeURIComponent(createdOrderId)}`} className="underline underline-offset-4">Check status or retry payment</Link><Link href="/shop" className="underline underline-offset-4">Continue shopping</Link></div></>}
      </section>}

      <div ref={mobileSummary} className="border-b border-[#EFEFEF] px-5 py-3 md:hidden">
        <button
          type="button"
          className="flex w-full items-center justify-between text-[15px] font-medium"
          aria-expanded={summaryOpen}
          onClick={() => setSummaryOpen((open) => !open)}
        >
          <span className="underline">{summaryOpen ? "Hide order summary" : "Show order summary"}</span>
          <span>{lkr(currentCoupon ? currentCoupon.totalMinor / 100 : totals.total)}</span>
        </button>
        {summaryOpen && (
          <div className="pt-4">
            <Summary checkoutAddons={checkoutAddons} addonsUnavailable={addonsUnavailable}
              couponCode={couponCode} onCouponCodeChange={setCouponCode} onApplyCoupon={applyCoupon} onRemoveCoupon={() => { setCoupon(null); setCouponCode(""); setCouponError(""); setCouponNotice(""); }} coupon={currentCoupon} couponBusy={couponBusy} couponError={couponError} couponNotice={couponNotice}
              items={items}
              orderAddons={orderAddons}
              areaId={form.area}
              deliveryEstimate={deliveryEstimate}
              onEdit={setEditingIndex}
              editingLocked={submitting}
              onQty={(index, delta) =>
                persist(items.flatMap((item, i) => (i === index ? (item.qty + delta < 1 ? [] : [{ ...item, qty: item.qty + delta }]) : [item])))
              }
              onRemove={(index) => persist(items.filter((_, i) => i !== index))}
              onAddSuggest={(row) => setOrderAddons((current) => [...current, { slug: row.slug, name: row.name, price: row.price }])}
              onRemoveAddon={(slug) => setOrderAddons((current) => current.filter((row) => row.slug !== slug))}
            />
          </div>
        )}
      </div>

      <div className="mx-auto grid max-w-[1080px] gap-0 px-5 py-8 md:grid-cols-[minmax(0,520px)_1px_minmax(0,400px)] md:justify-center md:gap-8 md:px-8 md:py-10">
        <section>
          {editNotice && <p role="status" className="mb-4 rounded-sm bg-brand-teal/10 px-3 py-2 text-sm text-brand-teal-dark">{editNotice}</p>}
          <div className="border-b border-[#e9e9e9] pb-4">
            <p className="text-[14px] text-[#707070]">Secure checkout</p>
            <h1 className="mt-1 text-[25px] font-medium tracking-tight">Your details</h1>
            <p className="mt-1 text-[16px] leading-relaxed text-mid">{whatsappCheckout ? "Enter your details and review your choices. Confirming places your order; our team will send payment details on WhatsApp." : "Enter your details, then pay in PayHere’s secure window."}</p>
          </div>

            <form
              noValidate
              className="mt-6 space-y-3 pb-28 md:pb-0"
              onSubmit={(event) => {
                event.preventDefault();
                pay();
              }}
            >
              <p className="text-[14px] font-normal">Where should we send your order?</p>
              <div className="grid grid-cols-2 gap-3">
                <Field id="firstName" label="First name" value={form.firstName} onChange={set("firstName")} error={errors.firstName} autoComplete="given-name" />
                <Field id="lastName" label="Last name" value={form.lastName} onChange={set("lastName")} error={errors.lastName} autoComplete="family-name" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Field id="phone" label="Mobile or WhatsApp" value={form.phone} onChange={set("phone")} error={errors.phone} autoComplete="tel" />
                <Field id="email" label="Email" type="email" value={form.email} onChange={set("email")} error={errors.email} autoComplete="email" />
              </div>
              <p className="-mt-2 text-[12px] text-[#777]">Use your country code, for example +44 7700 900123.</p>
              {form.showCompany ? (
                <Field id="company" label="Company name" value={form.company} onChange={set("company")} error={errors.company} autoComplete="organization" />
              ) : (
                <button type="button" className="text-[14px] underline" onClick={() => set("showCompany")(true)}>
                  Add company name
                </button>
              )}
              {!pickup && (
                <>
                  <Field id="address" label="Delivery address" value={form.address} onChange={set("address")} error={errors.address} autoComplete="street-address" />
                  <div className="grid grid-cols-2 gap-3">
                    <Field id="city" label="City" value={form.city} onChange={set("city")} error={errors.city} autoComplete="address-level2" />
                    <Field id="district" label="District" value={form.district} onChange={set("district")} error={errors.district} />
                  </div>
                  <Field id="postal" label="Postal code" value={form.postal} onChange={set("postal")} error={errors.postal} autoComplete="postal-code" />
                </>
              )}

              <fieldset className="pt-4">
                <legend className="text-[18px] font-medium">Delivery</legend>
                <p className="mt-1 mb-3 text-[14px] font-normal">Review the delivery fee and estimated timing before confirming.</p>
                <label className="mb-3 flex cursor-pointer items-start gap-3 rounded-xl border border-[#e8e8e8] bg-[#fafaf9] px-4 py-3">
                  <input
                    type="checkbox"
                    checked={form.needsWithinThreeDays}
                    onChange={(event) => {
                      const needsWithinThreeDays = event.target.checked;
                      setForm((current) => ({
                        ...current,
                        needsWithinThreeDays,
                        ...(!needsWithinThreeDays ? { area: "pickup" } : {}),
                      }));
                      setErrors((current) => ({ ...current, area: undefined }));
                      setSubmissionMessage("");
                    }}
                    className="mt-1 size-4 shrink-0 accent-[#111]"
                  />
                  <span>
                    <span className="block text-[14px] font-medium">I need my order within the next 3 days</span>
                    <span className="mt-1 block text-[13px] leading-relaxed text-[#666]">Tick this to request delivery within 3 days and make the LKR 500 delivery option available. We’ll confirm whether the timing is possible.</span>
                  </span>
                </label>
                <div className="grid grid-cols-1 gap-2">
                  {DELIVERY_AREAS.map((area) => (
                    <RadioRow
                      key={area.id}
                      name="delivery"
                      checked={form.area === area.id}
                      onChange={() => set("area")(area.id)}
                      disabled={!form.needsWithinThreeDays}
                      note={!form.needsWithinThreeDays ? "Unavailable unless your order is needed within 3 days" : undefined}
                      title={area.label}
                      price={lkr(area.fee)}
                      detail={deliveryEstimate?.preorder ? `${lkr(area.fee)} · Pre-order` : `${lkr(area.fee)}`}
                    />
                  ))}
                  <RadioRow
                    name="delivery"
                    checked={form.area === "pickup"}
                    onChange={() => set("area")("pickup")}
                    title={`Pickup — ${FULFILMENT.pickup.location}`}
                    detail="Collect when your order is ready"
                    price={FULFILMENT.pickup.fee === 0 ? "Free" : lkr(FULFILMENT.pickup.fee)}
                  />
                </div>
                {errors.area && (
                  <p id="area" className="mt-2 text-[12px]">
                    {errors.area}
                  </p>
                )}
              </fieldset>

              <label className="flex items-center gap-2 pt-2 text-[14px]">
                <input type="checkbox" checked={form.gift} onChange={(event) => set("gift")(event.target.checked)} />
                This is a gift
              </label>
              {form.gift && (
                <label className={`${fieldClass} block`}>
                  <span className="block text-[13px]">Gift message</span>
                  <textarea
                    id="giftMessage"
                    value={form.giftMessage}
                    maxLength={GIFT_LIMIT}
                    aria-invalid={errors.giftMessage ? true : undefined}
                    aria-describedby={errors.giftMessage ? "giftMessage-error" : undefined}
                    onChange={(event) => set("giftMessage")(event.target.value)}
                    className="mt-1 min-h-20 w-full resize-y bg-transparent outline-none"
                  />
                  <span className="text-[12px]">
                    {form.giftMessage.length}/{GIFT_LIMIT}
                  </span>
                  {errors.giftMessage && <span id="giftMessage-error" className="block text-[12px]">{errors.giftMessage}</span>}
                </label>
              )}
              {form.bagNotes && <label className={`${fieldClass} block`}>
                <span className="block text-[13px]">Order notes from your bag</span>
                <textarea id="bagNotes" value={form.bagNotes} maxLength={CHECKOUT_FIELD_RULES.bagNotes.maxLength} aria-invalid={errors.bagNotes ? true : undefined} aria-describedby={errors.bagNotes ? "bagNotes-error" : undefined} onChange={event => set("bagNotes")(event.target.value)} className="mt-1 min-h-20 w-full resize-y bg-transparent outline-none" />
                {errors.bagNotes && <span id="bagNotes-error" className="block text-[12px]">{errors.bagNotes}</span>}
              </label>}
              {form.showNotes ? (
                <label className={`${fieldClass} block`}>
                  <span className="block text-[13px]">Delivery note</span>
                  <textarea id="notes" value={form.notes} maxLength={CHECKOUT_FIELD_RULES.notes.maxLength} aria-invalid={errors.notes ? true : undefined} aria-describedby={errors.notes ? "notes-error" : undefined} onChange={(event) => set("notes")(event.target.value)} className="mt-1 min-h-16 w-full bg-transparent outline-none" />
                  {errors.notes && <span id="notes-error" className="block text-[12px]">{errors.notes}</span>}
                </label>
              ) : (
                <button type="button" className="text-[14px] underline" onClick={() => set("showNotes")(true)}>
                  Add a delivery note
                </button>
              )}
              <label className="flex items-center gap-2 text-[14px]">
                <input type="checkbox" checked={form.billingDifferent} onChange={(event) => set("billingDifferent")(event.target.checked)} />
                Billing address is different
              </label>
              {form.billingDifferent && (
                <div className="space-y-3">
                  <Field id="billAddress" label="Billing address" value={form.billAddress} onChange={set("billAddress")} error={errors.billAddress} />
                  <div className="grid grid-cols-2 gap-3">
                    <Field id="billCity" label="City" value={form.billCity} onChange={set("billCity")} error={errors.billCity} />
                    <Field id="billDistrict" label="District" value={form.billDistrict} onChange={set("billDistrict")} error={errors.billDistrict} />
                  </div>
                  <Field id="billPostal" label="Postal code" value={form.billPostal} onChange={set("billPostal")} error={errors.billPostal} />
                </div>
              )}

              <div className="pt-5">
                <div className="rounded-xl border border-[#e8e8e8] bg-[#fafaf9] px-4 py-4">
                  <div className="flex items-center justify-between gap-3"><span className="text-[14px] font-medium">{whatsappCheckout ? "Order via WhatsApp" : "Card payment"}</span>{!whatsappCheckout && <PaymentMarks />}</div>
                  <p className="mt-2 text-[15px] leading-relaxed text-mid">{whatsappCheckout ? "By confirming, you are placing an order with Colour Press. Your details and choices are saved exactly as submitted. Payment is pending; our team will send payment details via WhatsApp." : "Card number, expiry and security code are entered in PayHere’s secure window. We never receive or store them."}</p>
                </div>
                <DeliveryNotice items={items} areaId={form.area} deliveryEstimate={deliveryEstimate} className="mt-3 md:hidden" />
                <div className="hidden md:block">
                  {priceNotice && <p role="status" className="mt-4 rounded-lg bg-neutral-50 px-4 py-3 text-center text-[13px] leading-relaxed text-neutral-700">{priceNotice}</p>}
                  {checkoutError && <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-center text-[13px] leading-relaxed text-red-700">{checkoutError}</p>}
                  <PaymentButton onClick={pay} disabled={submitting || !!previousOrder || (!whatsappCheckout && !payHereReady)} className="mt-4 h-12 w-full">{payLabel}</PaymentButton>
                </div>
              </div>
            </form>
        </section>

        <div className="hidden bg-[#EFEFEF] md:block" aria-hidden="true" />

        <aside className="hidden h-fit rounded-[12px] border border-[#EFEFEF] bg-[#FAFAFA] p-5 md:sticky md:top-6 md:block md:self-start">
          <Summary checkoutAddons={checkoutAddons} addonsUnavailable={addonsUnavailable}
            couponCode={couponCode} onCouponCodeChange={setCouponCode} onApplyCoupon={applyCoupon} onRemoveCoupon={() => { setCoupon(null); setCouponCode(""); setCouponError(""); setCouponNotice(""); }} coupon={currentCoupon} couponBusy={couponBusy} couponError={couponError} couponNotice={couponNotice}
            previewLimit={2}
            items={items}
            orderAddons={orderAddons}
            areaId={form.area}
            deliveryEstimate={deliveryEstimate}
            onEdit={setEditingIndex}
            editingLocked={submitting}
            onQty={(index, delta) =>
              persist(items.flatMap((item, i) => (i === index ? (item.qty + delta < 1 ? [] : [{ ...item, qty: item.qty + delta }]) : [item])))
            }
            onRemove={(index) => persist(items.filter((_, i) => i !== index))}
            onAddSuggest={(row) => setOrderAddons((current) => [...current, { slug: row.slug, name: row.name, price: row.price }])}
            onRemoveAddon={(slug) => setOrderAddons((current) => current.filter((row) => row.slug !== slug))}
          />
        </aside>
      </div>

      <div className="fixed inset-x-0 bottom-0 border-t border-[#EFEFEF] bg-white px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:hidden">
        {priceNotice && <p role="status" className="mb-3 rounded-lg bg-neutral-50 px-4 py-3 text-center text-[13px] leading-relaxed text-neutral-700">{priceNotice}</p>}
        {checkoutError && <div role="alert" className="mb-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-center text-[13px] leading-relaxed text-red-700">{checkoutError}</div>}
        <PaymentButton onClick={pay} disabled={submitting || !!previousOrder || (!whatsappCheckout && !payHereReady)} className="h-12 w-full">{payLabel}</PaymentButton>
      </div>
      {editingIndex !== null && items[editingIndex] && productFor(items[editingIndex]) && <CheckoutCustomisation
        key={items[editingIndex].key}
        item={items[editingIndex]}
        product={productFor(items[editingIndex])}
        bandColourOptions={bandColourOptions}
        ribbonColourOptions={ribbonColourOptions}
        solidCoverColours={solidCoverColours}
        printedLetteringColours={printedLetteringColours}
        onSave={saveCustomisation}
        onCancel={() => setEditingIndex(null)}
      />}
    </main>
  );
}
