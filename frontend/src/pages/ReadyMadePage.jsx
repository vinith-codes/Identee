// pages/ReadyMadePage.jsx  —  /ready-made  (old /products links come here too)
//
// Shop your IDENTEE's start page: a card per collection (the client, 30 Oct 2026: "SCENE MOVIE PRODUCTS", no
// Men / Women split). A card opens the collection's page (CollectionPage): Oversized and Round Neck, then the tees
// with Unisex / Men / Women to filter by.
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import shopService from "../services/shopService";
import ShopPageHeader from "../components/ShopPageHeader";
import { SHOPS } from "../utils/shopNames";
import { useShopOpen } from "../utils/shopOpen";
import ShopComingSoon from "../components/ShopComingSoon";
import ReadyDesignGrid from "../components/shop/ReadyDesignGrid";
import ShopAsk from "../components/shop/ShopAsk";
import { SHOP_CSS } from "../components/shop/shopStyles";
import { imageUrl } from "../utils/imageUrl";
import { collectionInfo, collectionLink } from "../utils/shopRules";
import useTrend from "../utils/useTrend";
import TrendCollectionCard from "../components/shop/TrendCollectionCard";
import useShopTheme from "../utils/useShopTheme";
import { ThemeCss, ThemedCollectionCard } from "../components/shop/theme/ThemeParts";

// one collection: four of its tees, its name, how many tees and in which styles
function CollectionCard({ c }) {
  const info = collectionInfo(c.key, c.name);
  return (
    <Link className="sh-collection" to={collectionLink(c.key)} aria-label={`${info.name}: ${c.count} tees`}>
      <span className={`sh-collection-pics${c.photos.length < 4 ? " n1" : ""}`} aria-hidden="true">
        {(c.photos.length < 4 ? c.photos.slice(0, 1) : c.photos).map((src) => (
          <img key={src} src={imageUrl(src, 400)} alt="" loading="lazy" />
        ))}
      </span>
      <span className="sh-collection-text">
        <b>{info.name}</b>
        {info.text && <span>{info.text}</span>}
        <span>
          {c.count} tee{c.count === 1 ? "" : "s"}
          {c.styles.length ? ` · ${c.styles.join(" & ")}` : ""}
        </span>
        <span className="sh-style-go">Shop now →</span>
      </span>
    </Link>
  );
}

// a trend's collection (GTA, 24 Nov 2026): same-size card that says "your photo → GTA version" — the others as before
// (1 Dec 2026) a collection whose theme is set to show on the Shop home: its card in the theme (Collection themes)
function AnyCollection({ c }) {
  const trend = useTrend(c.key);
  const theme = useShopTheme(c.key);
  if (theme?.where?.home) return <ThemedCollectionCard theme={theme} c={{ ...c, name: collectionInfo(c.key, c.name).name }} to={collectionLink(c.key)} />;
  return trend ? <TrendCollectionCard trend={trend} c={c} /> : <CollectionCard c={c} />;
}

export default function ReadyMadePage() {
  const shop = useShopOpen();
  const [collections, setCollections] = useState(null);
  const [facets, setFacets] = useState(null); // the shop's colours, styles, sizes: what the Ask bar may filter by
  const [error, setError] = useState("");

  useEffect(() => {
    if (!shop.open) return undefined;
    let alive = true;
    shopService
      .listProducts({ limit: 1 })
      .then((d) => {
        if (!alive) return;
        setCollections(d.facets?.collections || []);
        setFacets(d.facets || {});
      })
      .catch(() => alive && setError("Couldn't load the collections. Please try again."));
    return () => {
      alive = false;
    };
  }, [shop.open]);

  if (!shop.open) return <div style={{ background: "#FFFFFF", minHeight: "100vh" }}>{shop.known && <ShopComingSoon />}</div>;

  return (
    <div style={{ background: "#FFFFFF", minHeight: "100vh" }}>
      <main className="sh-wrap" style={{ maxWidth: 1280, margin: "0 auto", padding: "32px 20px 64px" }}>
        <style>{SHOP_CSS}</style>
        <ThemeCss />
        <ShopPageHeader
          eyebrow="Ready to wear"
          title={SHOPS.shop.name}
          text="Finished designs, ready to wear. Every tee can be customized, and they all ship free."
          switchTo={{ to: SHOPS.create.to, label: `${SHOPS.create.name} instead →` }}
        />
        {/* "black anime tee under ₹500": the ready tees that fit, from every collection (round 8, 11 Nov 2026) */}
        <ShopAsk facets={facets} />
        {/* the IDENTEE designs that have no category yet (26 Oct 2026); nothing shows while there are none */}
        <ReadyDesignGrid category="none" />
        {error && <p className="sh-error">{error}</p>}
        <div className="sh-collections">
          {collections === null && !error
            ? [0, 1].map((i) => <div key={i} className="sh-skel" style={{ aspectRatio: "5 / 5.4", borderRadius: 20 }} />)
            : (collections || []).map((c) => <AnyCollection key={c.key} c={c} />)}
        </div>
        {collections?.length === 0 && <p style={{ color: "#71695B" }}>New collections are coming soon.</p>}
      </main>
    </div>
  );
}
