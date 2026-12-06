export const STATUS: Record<string, 400 | 429> = {
  name_required: 400,
  name_too_long: 400,
  invalid_grants: 400,
  exceeds_member_grants: 400,
  too_many_requests: 429,
};
