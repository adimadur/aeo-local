"use client";

import { useState } from "react";
import { PROMPTS_PER_CATEGORY } from "@/lib/generation-constants";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface CategoryPrompt {
  id: string;
  text: string;
  /** When true the prompt was already run in a previous partial report. */
  isRan?: boolean;
}

export interface CategoryWithPrompts {
  id: string;
  name: string;
  prompts: CategoryPrompt[];
}

export interface PromptCategoryAccordionProps {
  categories: CategoryWithPrompts[];
  maxPromptsPerCategory?: number;
  onUpdateText: (categoryIndex: number, promptIndex: number, text: string) => void;
  onRemove: (categoryIndex: number, promptIndex: number) => void;
  onAdd: (categoryIndex: number) => void;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function PromptCategoryAccordion({
  categories,
  maxPromptsPerCategory = PROMPTS_PER_CATEGORY,
  onUpdateText,
  onRemove,
  onAdd,
}: PromptCategoryAccordionProps) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  function toggleCollapse(categoryId: string) {
    setCollapsed((prev) => {
      const isCurrentlyOpen = !prev[categoryId];
      // Close all, then toggle the clicked one (accordion: one open at a time)
      const allClosed: Record<string, boolean> = {};
      categories.forEach((c) => {
        allClosed[c.id] = true;
      });
      if (isCurrentlyOpen) {
        return allClosed;
      }
      return { ...allClosed, [categoryId]: false };
    });
  }

  if (categories.length === 0) return null;

  return (
    <div className="grid grid-cols-1 gap-3">
      {categories.map((cat, catIdx) => {
        const isCollapsed = collapsed[cat.id] !== false;
        const ranPrompts = cat.prompts.filter((p) => p.isRan);
        const remainingPrompts = cat.prompts.filter((p) => !p.isRan);
        const totalPrompts = cat.prompts.length;
        const canAdd = totalPrompts < maxPromptsPerCategory;

        return (
          <div
            key={cat.id}
            className={`rounded-2xl border border-zinc-200 bg-white overflow-hidden transition-all`}
          >
            {/* Category header */}
            <button
              type="button"
              onClick={() => toggleCollapse(cat.id)}
              className="w-full flex items-center justify-between px-4 py-3 text-left hover:bg-zinc-50 transition-colors"
            >
              <div className="flex items-center gap-3 flex-1 min-w-0">
                <div className="min-w-0">
                  <span className="text-sm font-semibold text-zinc-900 block truncate">
                    {cat.name}
                  </span>
                  {isCollapsed && (
                    <span className="text-[11px] text-zinc-400">
                      {totalPrompts}/{maxPromptsPerCategory} prompts
                    </span>
                  )}
                </div>
              </div>
              <svg
                className={`h-4 w-4 shrink-0 text-zinc-400 transition-transform duration-200 ${
                  isCollapsed ? "" : "rotate-180"
                }`}
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M19 9l-7 7-7-7"
                />
              </svg>
            </button>

            {/* Prompt rows */}
            {!isCollapsed && (
              <div className="border-t border-zinc-100 max-h-85 overflow-y-auto">
                {/* Already-ran prompts (read-only) */}
                {ranPrompts.map((p) => {
                  const promptIdx = cat.prompts.findIndex((cp) => cp.id === p.id);
                  return (
                    <div
                      key={p.id}
                      className="flex items-center gap-3 px-4 py-2 bg-zinc-50/60 border-b border-zinc-50"
                    >
                      <svg
                        className="h-3.5 w-3.5 text-emerald-500 shrink-0"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth={2.5}
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M5 13l4 4L19 7"
                        />
                      </svg>
                      <span className="flex-1 text-[13px] text-zinc-500 line-through">
                        {p.text}
                      </span>
                      <span className="text-[10px] rounded-md bg-emerald-100 text-emerald-700 px-1.5 py-0.5 font-medium">
                        Ran
                      </span>
                    </div>
                  );
                })}

                {/* Editable remaining prompts */}
                {remainingPrompts.map((p) => {
                  const promptIdx = cat.prompts.findIndex((cp) => cp.id === p.id);
                  return (
                    <div
                      key={p.id}
                      className="flex items-center gap-2 px-4 py-2 border-b border-zinc-50 last:border-b-0"
                    >
                      <input
                        type="text"
                        value={p.text}
                        onChange={(e) => onUpdateText(catIdx, promptIdx, e.target.value)}
                        className="flex-1 text-[13px] text-zinc-700 bg-transparent border-none outline-none px-0 py-0 focus:ring-0"
                        placeholder="Enter a prompt..."
                      />
                      <button
                        type="button"
                        onClick={() => onRemove(catIdx, promptIdx)}
                        className="shrink-0 p-1 text-zinc-300 hover:text-red-500 transition-colors"
                        title="Remove prompt"
                      >
                        <svg
                          className="h-3.5 w-3.5"
                          fill="none"
                          viewBox="0 0 24 24"
                          stroke="currentColor"
                          strokeWidth={2}
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            d="M6 18L18 6M6 6l12 12"
                          />
                        </svg>
                      </button>
                    </div>
                  );
                })}

                {/* Add prompt button or limit message */}
                {canAdd ? (
                  <button
                    type="button"
                    onClick={() => onAdd(catIdx)}
                    className="w-full flex items-center gap-2 px-4 py-2 text-xs text-zinc-400 hover:text-zinc-600 hover:bg-zinc-50 transition-colors"
                  >
                    <svg
                      className="h-3.5 w-3.5"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                      strokeWidth={2}
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M12 4v16m8-8H4"
                      />
                    </svg>
                    Add prompt ({totalPrompts}/{maxPromptsPerCategory})
                  </button>
                ) : (
                  <p className="px-4 py-2 text-[11px] text-zinc-400">
                    Maximum {maxPromptsPerCategory} prompts per category.
                  </p>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
