"use client";

import { productLinks } from "../lib/product-links";
import { ProductLinksDirectory } from "./product-links-directory";
import { WindowTitle } from "./application-frame";

export function ProductLinksAppContent() {
  return (
    <div className="product-links-app-content">
      <header className="product-links-intro">
        <WindowTitle>Products I use</WindowTitle>
        <p>Marketplace links are affiliate links.</p>
      </header>
      <ProductLinksDirectory links={productLinks} />
    </div>
  );
}
