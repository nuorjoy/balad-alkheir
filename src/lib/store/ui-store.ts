"use client";

import { create } from "zustand";

export interface MediaItem {
  id: number;
  type: "photo" | "video";
  category: "relief" | "empower" | "training" | "peace";
  date: number;
  src: string;
  thumb?: string;
  // Real localized title fields (Arabic primary, English optional).
  // Replaces the legacy `titleKey: number` mapping into the dictionary,
  // which returned the wrong title (Nth dictionary entry instead of the
  // real item title) for API-backed media items.
  title: string;
  titleEn: string | null;
  // Optional localized description + location (shown when the lightbox
  // is extended). Passed through from the API item when available.
  description?: string | null;
  descriptionEn?: string | null;
  location?: string | null;
  locationEn?: string | null;
}

interface UIState {
  // Mobile menu
  isMobileMenuOpen: boolean;
  openMobileMenu: () => void;
  closeMobileMenu: () => void;

  // Lightbox
  lightboxItem: MediaItem | null;
  openLightbox: (item: MediaItem) => void;
  closeLightbox: () => void;
}

export const useUIStore = create<UIState>((set) => ({
  isMobileMenuOpen: false,
  openMobileMenu: () => set({ isMobileMenuOpen: true }),
  closeMobileMenu: () => set({ isMobileMenuOpen: false }),

  lightboxItem: null,
  openLightbox: (item) => set({ lightboxItem: item }),
  closeLightbox: () => set({ lightboxItem: null }),
}));
