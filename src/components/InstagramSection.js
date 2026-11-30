"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { Play, ArrowUpRight } from "lucide-react";
import InstagramIcon from "@/components/InstagramIcon";
import { INSTAGRAM_FEED } from "@/data/instagram";
import { SITE_CONFIG } from "@/config/site";
import { FadeIn } from "@/components/MotionPrimitives";

export default function InstagramSection({ initialPosts = null }) {
  const hasInitialPosts = Array.isArray(initialPosts);
  const [livePosts, setLivePosts] = useState(hasInitialPosts ? initialPosts : []);

  useEffect(() => {
    if (hasInitialPosts) return undefined;
    let active = true;
    fetch("/api/instagram")
      .then((res) => res.json())
      .then((data) => {
        if (!active) return;
        if (data.ok && Array.isArray(data.posts) && data.posts.length > 0) {
          setLivePosts(data.posts);
        }
      })
      .catch(() => {
        // Keep curated fallback if Appwrite is unavailable
      });
    return () => {
      active = false;
    };
  }, [hasInitialPosts]);

  const cards =
    livePosts.length > 0
      ? livePosts.map((post) => ({
          id: post.$id,
          title: post.contentType === "REEL" ? "Watch Reel" : "View Post",
          caption: post.caption || "Handcrafted wooden moments from @motherwood_toys",
          isReel: post.contentType === "REEL",
          image:
            post.imageUrl ||
            "/images/products/montessori-swing/montessori-swing-1.jpg",
          alt:
            post.caption ||
            `MotherWood Toys Instagram ${post.contentType === "REEL" ? "Reel" : "Post"}`,
          postUrl: post.postUrl,
        }))
      : INSTAGRAM_FEED.map((item) => ({
          id: item.id,
          title: item.title,
          caption: item.caption,
          isReel: item.mediaType === "reel",
          image: item.image,
          alt: item.alt,
          postUrl: item.postUrl,
        }));

  return (
    <section
      id="instagram"
      className="border-y border-[#E6DDD0] bg-[#F0E9DE]/60 py-16 lg:py-20"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <FadeIn>
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-[#405B45]">
                <InstagramIcon className="h-3.5 w-3.5" />
                {SITE_CONFIG.instagramHandle}
              </p>
              <h2 className="mt-1.5 font-serif text-3xl text-[#35251D] sm:text-4xl">
                A Little World of MotherWood
              </h2>
              <p className="mt-2 max-w-xl text-sm leading-relaxed text-[#5C4E43] sm:text-base">
                Little moments, creative adventures and beautiful creations from
                our community.
              </p>
            </div>

            <a
              href={SITE_CONFIG.instagramUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex shrink-0 items-center gap-2 self-start rounded-full bg-[#35251D] px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#4B362B] sm:self-auto"
            >
              <InstagramIcon className="h-4 w-4" />
              Follow on Instagram
              <ArrowUpRight className="h-3.5 w-3.5" />
            </a>
          </div>
        </FadeIn>

        {/* Horizontal Swipe on Mobile / 6-Card Editorial Row on Desktop */}
        <div className="no-scrollbar -mx-4 mt-8 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-2 lg:mx-0 lg:grid lg:grid-cols-6 lg:gap-4 lg:overflow-visible lg:px-0 lg:pb-0">
          {cards.map((item) => (
            <a
              key={item.id}
              href={item.postUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`${item.isReel ? "Instagram Reel" : "Instagram Post"}: ${item.caption}`}
              className="group relative w-[58vw] shrink-0 snap-start overflow-hidden rounded-2xl border border-[#E6DDD0] bg-[#35251D] sm:w-[34vw] lg:w-auto"
            >
              <div className="relative aspect-[3/4] w-full overflow-hidden">
                <Image
                  src={item.image}
                  alt={item.alt}
                  width={600}
                  height={800}
                  loading="lazy"
                  className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                  sizes="(max-width: 640px) 58vw, (max-width: 1024px) 34vw, 16vw"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#252821]/85 via-[#252821]/10 to-transparent" />

                {item.isReel && (
                  <span
                    aria-label="Instagram Reel"
                    className="absolute right-3 top-3 inline-flex h-8 w-8 items-center justify-center rounded-full bg-white/90 text-[#35251D] shadow-xs backdrop-blur-xs"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                  </span>
                )}

                <div className="absolute inset-x-0 bottom-0 p-3.5 text-white">
                  <p className="font-serif text-sm leading-snug">{item.title}</p>
                  <p className="mt-1 line-clamp-2 text-[11px] text-white/80">
                    {item.caption}
                  </p>
                </div>
              </div>
            </a>
          ))}
        </div>
      </div>
    </section>
  );
}
