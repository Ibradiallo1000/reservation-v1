// ✅ src/types/companyTypes.ts

import type React from "react";
import { Timestamp } from "firebase/firestore";

/* =========================
   SOCIAL & FOOTER
========================= */
export interface SocialMediaLinks {
  facebook?: string;
  instagram?: string;
  twitter?: string;
  linkedin?: string;
  youtube?: string;
  tiktok?: string;
  whatsapp?: string;
  [key: string]: string | undefined;
}

/* =========================
   WHY CHOOSE US (legacy, conservé pour compat)
========================= */
export interface WhyChooseItem {
  label: string;
  description?: string;
  icon?: "shield" | "clock" | "award" | "support" | "star" | "bus";
}

/* =========================
   ABOUT (section dynamique vitrine)
========================= */
export interface CompanyAbout {
  description?: string;
  /** Description en anglais (vitrine bilingue). */
  descriptionEn?: string;
  yearsExperience?: number;
  destinationsCount?: number;
  satisfactionRate?: number;
  support24h?: boolean;
}

/* =========================
   FOOTER
========================= */
export interface FooterConfig {
  showAbout?: boolean;
  showContact?: boolean;
  showSocial?: boolean;
  showTestimonials?: boolean;
  showLegalLinks?: boolean;
  customLinks?: {
    label: string;
    url: string;
    external?: boolean;
  }[];
  testimonialButtonText?: string;
  aboutTitle?: string;
  contactTitle?: string;
  socialTitle?: string;
  testimonialsTitle?: string;
}

/* =========================
   AGENCE
========================= */
export interface Agence {
  longitude: number;
  latitude: number;
  id: string;
  nomAgence: string;
  ville: string;
  pays: string;
  quartier?: string;
  adresse?: string;
  telephone?: string;
  companyId: string;
  statut?: "active" | "inactive";
  /** Fuseau IANA pour KPI / journées agence (ex. Africa/Bamako, Africa/Niamey). */
  timezone?: string;
}

/** Alias pour compatibilité avec le code utilisant le nom anglais */
export type Agency = Agence;

/* =========================
   TRIPS / SEARCH
========================= */
export interface TripSuggestion {
  departure: string;
  arrival: string;
  price?: number;
  /** La même paire de villes existe dans les deux sens. */
  bidirectional?: boolean;
  count?: number;
  days?: string[];
  imageUrl?: string;
  duration?: string;
}

/* =========================
   HERO SECTION
========================= */
export interface CityInputProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  suggestions: string[];
  onSelectSuggestion: (city: string) => void;
  icon: React.ReactNode;
  placeholder: string;
  classes: Record<string, string>;
}

/* =========================
   PAYMENTS
========================= */
export type PaymentMethod =
  | "espèces"
  | "mobile_money"
  | "carte"
  | "orange_money"
  | "mtn_money";

export interface PaymentConfig {
  methods: PaymentMethod[];
  defaultMethod?: PaymentMethod;
}

/* =========================
   PLAN
========================= */
export type PlanType = "free" | "premium" | "pro" | "enterprise";

/* =========================
   COMPANY (VERSION PROPRE)
========================= */
export interface Company {
  status?: string;
  id: string;
  nom: string;
  /** Code court affiché sur bordereaux / colis (optionnel). */
  code?: string;
  slug: string;

  /** Code pays ISO 3166-1 alpha-2 canonique. `pays` reste lu pour compatibilité. */
  countryCode?: import("@/config/supportedCountries").SupportedCountryCode;

  /** Custom domain (e.g. "malitrans.com"). Resolved when hostname is not *.teliya.app */
  customDomain?: string;

  /* --- Flags plan --- */
  publicPageEnabled?: boolean;
  onlineBookingEnabled?: boolean;
  guichetEnabled?: boolean;

  /* --- Infos générales --- */
  sousTitre?: string;
  description?: string;
  logoUrl?: string;
  banniereUrl?: string;

  /* --- Thème --- */
  couleurPrimaire?: string;
  couleurSecondaire?: string;
  couleurAccent?: string;
  couleurTertiaire?: string;
  themeStyle?: string;

  /* --- Devise --- */
  devise?: string;
  deviseSymbol?: string;

  /* --- Contact --- */
  email?: string;
  pays?: string;
  telephone?: string;
  adresse?: string;
  horaires?: string;

  /* --- Vitrine --- */
  accroche?: string;
  instructionRecherche?: string;

  /* --- À propos (dynamique) --- */
  about?: CompanyAbout;

  /* ⚠️ On supprime sliderImages si on enlève les sliders */
  imagesSlider?: string[];

  /* --- SERVICES À BORD --- */
  services?: string[];

  /* --- WHY CHOOSE (NOUVEAU) --- */
  whyChooseUs?: {
    items: WhyChooseItem[];
  };

  /* --- Autres --- */
  socialMedia?: SocialMediaLinks;
  footerConfig?: FooterConfig;
  responsable?: string;
  plan?: PlanType;
  commission?: number;
  preuveUrl?: string;

  villesDisponibles?: string[];
  suggestions?: string[];
  featuredTrips?: unknown[];

  paymentConfig?: PaymentConfig;

  /**
   * Préfixe des références colis / courrier (ticket, étiquette) avant numéro séquentiel serveur.
   * Ex. "COL" → COL-48227436. Lettres/chiffres uniquement ; si absent : ENV.
   */
  courierShipmentReferencePrefix?: string;

  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}
