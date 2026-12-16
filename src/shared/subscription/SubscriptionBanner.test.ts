import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import SubscriptionBanner from "./SubscriptionBanner";

function trial(end?: Date) {
  return renderToStaticMarkup(createElement(SubscriptionBanner, {
    subscriptionStatus: "trial", trialEndsAt: end,
  }));
}

it("explique la gratuité pendant les 30 jours", () => {
  const html = trial(new Date(Date.now() + 30 * 86400000));
  expect(html).toContain("30 jours");
  expect(html).toContain("Aucun paiement d’abonnement");
});

it("distingue une échéance dépassée et une date inconnue", () => {
  expect(trial(new Date(0))).toContain("expirée");
  expect(trial(new Date(0))).not.toContain("Aucun paiement");
  expect(trial()).toContain("confirmer la date");
  expect(trial(new Date(NaN))).not.toContain("NaN");
});
