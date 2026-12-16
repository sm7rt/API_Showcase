/** Hand-made parts of the catalog: names, descriptions and table columns (SHOP-4.1, design §4). */

type Columns = [key: string, label: string][];

interface Override {
  name?: string;
  description?: string;
  columns?: Columns;
}

const ORDER_COLUMNS: Columns = [
  ["id", "ID"],
  ["name", "Order"],
  ["createdAt", "Created"],
  ["displayFinancialStatus", "Payment"],
  ["displayFulfillmentStatus", "Fulfillment"],
  ["totalPriceSet.shopMoney.amount", "Total"],
  ["currencyCode", "Currency"],
];

const FULFILLMENT_ORDER_COLUMNS: Columns = [
  ["id", "ID"],
  ["orderName", "Order"],
  ["status", "Status"],
  ["requestStatus", "Request"],
  ["assignedLocation.name", "Location"],
  ["fulfillBy", "Fulfill by"],
];

const STOCK_DOCUMENT: Columns = [
  ["id", "ID"],
  ["name", "Name"],
  ["status", "Status"],
];

export const OVERRIDES: Record<string, Override> = {
  shop: { name: "Get store details", description: "The connected store: name, plan, currency, time zone and settings." },
  products: {
    columns: [
      ["id", "ID"],
      ["title", "Title"],
      ["status", "Status"],
      ["vendor", "Vendor"],
      ["productType", "Type"],
      ["totalInventory", "Inventory"],
      ["priceRangeV2.minVariantPrice.amount", "Price from"],
    ],
  },
  product_variants: {
    columns: [
      ["id", "ID"],
      ["displayName", "Variant"],
      ["sku", "SKU"],
      ["price", "Price"],
      ["inventoryQuantity", "Inventory"],
      ["availableForSale", "For sale"],
    ],
  },
  collections: {
    columns: [
      ["id", "ID"],
      ["title", "Title"],
      ["handle", "Handle"],
      ["productsCount.count", "Products"],
      ["updatedAt", "Updated"],
    ],
  },
  collection_conditions_sources_by_app: { columns: [["app.title", "App"]] },
  orders: { columns: ORDER_COLUMNS },
  draft_orders: {
    columns: [
      ["id", "ID"],
      ["name", "Draft order"],
      ["status", "Status"],
      ["email", "Email"],
      ["totalPriceSet.shopMoney.amount", "Total"],
      ["createdAt", "Created"],
    ],
  },
  customers: {
    columns: [
      ["id", "ID"],
      ["displayName", "Name"],
      ["defaultEmailAddress.emailAddress", "Email"],
      ["numberOfOrders", "Orders"],
      ["amountSpent.amount", "Spent"],
      ["state", "Account"],
    ],
  },
  inventory_items: {
    columns: [
      ["id", "ID"],
      ["sku", "SKU"],
      ["tracked", "Tracked"],
      ["unitCost.amount", "Unit cost"],
      ["locationsCount.count", "Locations"],
      ["updatedAt", "Updated"],
    ],
  },
  inventory_transfers: { columns: STOCK_DOCUMENT },
  inventory_shipments: { columns: STOCK_DOCUMENT },
  locations: {
    columns: [
      ["id", "ID"],
      ["name", "Name"],
      ["address.city", "City"],
      ["address.country", "Country"],
      ["isActive", "Active"],
      ["fulfillsOnlineOrders", "Online orders"],
    ],
  },
  fulfillment_orders: { columns: FULFILLMENT_ORDER_COLUMNS },
  assigned_fulfillment_orders: { columns: FULFILLMENT_ORDER_COLUMNS },
  manual_holds_fulfillment_orders: { columns: FULFILLMENT_ORDER_COLUMNS, name: "List fulfillment orders on hold" },
  discount_nodes: {
    name: "List discounts",
    columns: [
      ["id", "ID"],
      ["discount.title", "Title"],
      ["discount.__typename", "Type"],
      ["discount.status", "Status"],
      ["discount.startsAt", "Starts"],
      ["discount.endsAt", "Ends"],
    ],
  },
  discount_node: { name: "Get discount" },
  discount_nodes_count: { name: "Count discounts" },
  code_discount_node_by_code: { name: "Find a discount by its code" },
  gift_cards: {
    columns: [
      ["id", "ID"],
      ["maskedCode", "Code"],
      ["balance.amount", "Balance"],
      ["balance.currencyCode", "Currency"],
      ["enabled", "Enabled"],
      ["expiresOn", "Expires"],
    ],
  },
  customer_segment_members: {
    columns: [
      ["node.displayName", "Name"],
      ["node.numberOfOrders", "Orders"],
      ["node.amountSpent.amount", "Spent"],
      ["node.createdAt", "Created"],
    ],
  },
  app_discount_types_nodes: { name: "List app discount types, by page" },
  consent_policy: { name: "List consent policies" },
  locations_available_for_delivery_profiles_connection: { name: "List locations for delivery profiles" },
  script_tag: { description: "Retrieves a script tag by its ID." },
  script_tags: { description: "Scripts that apps load on the store's pages." },
  shopifyql_query: { name: "Run a ShopifyQL report" },
  return_calculate: { name: "Calculate a return" },
  requested_order_edit_calculate: { name: "Calculate a requested order edit" },
  nodes: { name: "Get several records by ID", description: "Shows the type of each ID. To see a record's fields, use its own action or run a GraphQL query." },
  node: { name: "Get any record by ID", description: "Shows the type of an ID. To see the record's fields, use its own action or run a GraphQL query." },
};
