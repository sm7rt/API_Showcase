/** Hand-made parts of the catalog: names, descriptions and table columns (SHOP-4.1, design §4). */

type Columns = [key: string, label: string][];

interface Override {
  name?: string;
  description?: string;
  columns?: Columns;
  /** Inputs to mask in the returned request and history (SHOP-6.2), e.g. "input.sessionToken". */
  sensitive?: string[];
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

/** Phase B: names the generator can't make readable, and secrets the user types. */
const WRITES: Record<string, Override> = {
  app_purchase_one_time_create: { name: "Create one-time app purchase" },
  cash_drawer_find_or_create: { name: "Find or create cash drawer" },
  channel_full_sync: { name: "Sync whole channel" },
  comment_not_spam: { name: "Mark comment as not spam" },
  comment_spam: { name: "Mark comment as spam" },
  company_contact_remove_from_company: { name: "Remove contact from company" },
  customer_payment_method_create_from_duplication_data: {
    name: "Create customer payment method from another store's",
    sensitive: ["encryptedDuplicationData"],
  },
  customer_payment_method_credit_card_create: { sensitive: ["sessionId"] },
  customer_payment_method_credit_card_update: { sensitive: ["sessionId"] },
  data_sale_opt_out: { name: "Opt a customer out of data sale" },
  delegate_access_token_destroy: { sensitive: ["accessToken"] },
  delivery_customization_activation: { name: "Activate or deactivate delivery customizations" },
  draft_order_calculate: { sensitive: ["input.sessionToken"] },
  draft_order_create: { sensitive: ["input.sessionToken"] },
  draft_order_create_from_order: { name: "Create draft order from order" },
  draft_order_update: { sensitive: ["input.sessionToken"] },
  file_acknowledge_update_failed: { name: "Acknowledge failed file update" },
  flow_trigger_receive: { name: "Send a trigger to Shopify Flow" },
  fulfillment_order_line_items_prepared_for_pickup: { name: "Mark fulfillment orders as ready for pickup" },
  gift_card_create: { sensitive: ["input.code"] },
  payment_customization_activation: { name: "Activate or deactivate payment customizations" },
  point_of_sale_device_payment_session_count: { name: "Count cash in point of sale device payment session" },
  product_full_sync: { name: "Sync all products" },
  publishable_publish: { name: "Publish to sales channels" },
  publishable_unpublish: { name: "Unpublish from sales channels" },
  remove_from_return: { name: "Remove items from return" },
  reverse_delivery_create_with_shipping: { name: "Create reverse delivery with shipping" },
  url_redirect_bulk_delete_by_saved_search: { name: "Bulk delete by saved search (URL redirect)" },
  url_redirect_bulk_delete_by_search: { name: "Bulk delete by search (URL redirect)" },
};

export const OVERRIDES: Record<string, Override> = {
  ...WRITES,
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
