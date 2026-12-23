// A single synthetic order for the Dokan showcase seller, never a customer checkout.
export const DOKAN_SAMPLE_ORDER_ID = 'd0ca0000-0000-4000-8000-000000000001';
export const isDokanSampleOrder = (publicId: unknown) => publicId === DOKAN_SAMPLE_ORDER_ID;
