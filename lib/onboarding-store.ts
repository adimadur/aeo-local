import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";

interface BrandDetails {
  url: string;
  name: string;
  description: string;
  industry: string;
  products: string;
  country: string;
  domain: string;
  crawledContent?: string;
  brandAliases?: string[];
}

interface CategoryData {
  name: string;
  description: string;
}

interface PromptData {
  categoryName: string;
  text: string;
  enabled: boolean;
}

interface OnboardingState {
  /**
   * Clerk ID of the user this in-progress onboarding state belongs to.
   *
   * Why: sessionStorage survives Clerk sign-out (it's tied to the browser tab,
   * not the auth session). Without this field, user A's partial onboarding
   * state would leak to user B if they signed in on the same tab.
   *
   * - null before the first mount (fresh session)
   * - set to the current clerkId on mount via `setOwner`
   * - compared on subsequent mounts; mismatch triggers `adoptOwner` which
   *   resets all state and re-stamps the owner.
   */
  ownerClerkId: string | null;

  step: number;
  brand: BrandDetails | null;
  categories: CategoryData[];
  prompts: PromptData[];

  setStep: (step: number) => void;
  setBrand: (brand: BrandDetails) => void;
  setCategories: (categories: CategoryData[]) => void;
  setPrompts: (prompts: PromptData[]) => void;
  updatePrompt: (index: number, data: Partial<PromptData>) => void;
  deletePrompt: (index: number) => void;

  /** Clears categories + prompts. Called from step 1 when the user re-analyzes
   *  a URL — hitting Analyze means "start fresh for this brand". */
  clearDownstream: () => void;

  /** Stamp the current user on a pristine store (no prior owner). */
  setOwner: (clerkId: string) => void;

  /** A different user signed in — wipe everything and stamp the new owner. */
  adoptOwner: (clerkId: string) => void;

  reset: () => void;
}

export const useOnboardingStore = create<OnboardingState>()(
  persist(
    (set) => ({
      ownerClerkId: null,
      step: 1,
      brand: null,
      categories: [],
      prompts: [],

      setStep: (step) => set({ step }),
      setBrand: (brand) => set({ brand }),
      setCategories: (categories) => set({ categories }),
      setPrompts: (prompts) => set({ prompts }),
      updatePrompt: (index, data) =>
        set((state) => ({
          prompts: state.prompts.map((p, i) =>
            i === index ? { ...p, ...data } : p
          ),
        })),
      deletePrompt: (index) =>
        set((state) => ({
          prompts: state.prompts.filter((_, i) => i !== index),
        })),

      clearDownstream: () => set({ categories: [], prompts: [] }),

      setOwner: (clerkId) => set({ ownerClerkId: clerkId }),

      adoptOwner: (clerkId) =>
        set({
          ownerClerkId: clerkId,
          step: 1,
          brand: null,
          categories: [],
          prompts: [],
        }),

      reset: () =>
        set({
          ownerClerkId: null,
          step: 1,
          brand: null,
          categories: [],
          prompts: [],
        }),
    }),
    {
      name: "onboarding-state",
      storage: createJSONStorage(() => sessionStorage),
    }
  )
);
