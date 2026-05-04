"use client";

import { motion } from "framer-motion";

export function DashboardShowcase() {
  return (
    <section className="relative overflow-hidden -mt-24 md:-mt-40 mb-12">
      <div className="mx-auto w-full max-w-[1200px] px-6 relative z-10">
        <motion.div
          initial={{ opacity: 0, y: 40 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8, ease: "easeOut" }}
          className="relative"
        >
          <img
            src="/image1.png"
            alt="codepup.ai Dashboard"
            className="w-full h-auto rounded-2xl border border-black/5 shadow-xl shadow-black/10"
          />
        </motion.div>
      </div>
    </section>
  );
}
