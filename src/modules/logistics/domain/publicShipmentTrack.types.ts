import type { Bytes } from "firebase/firestore";

export type ClientTrackPayload = {
  clientStatusLabel: string;
  currentAgencyName: string;
  destinationAgencyName: string;
  timelineLines: { text: string; sub?: string; done: boolean }[];
};

export interface PublicShipmentTrackDoc {
  companyId: string;
  version: 3;
  iv: Bytes;
  ciphertext: Bytes;
  updatedAt: unknown;
}
