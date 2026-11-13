import { createContext, useContext } from "react";
import { previewCatalogLookups } from "./catalogLookups";

export const CatalogLookupContext = createContext(previewCatalogLookups);
export const useCatalogLookups = () => useContext(CatalogLookupContext);
