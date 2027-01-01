import { categories } from "../../shared/model";

const common = {
  title: { type: "string", description: "Short name, max 120 characters" },
  date: { type: "string", description: "YYYY-MM-DD in trip time zone" },
};
const money = { type: "string", description: "INR digits without separators, up to two decimal places" };
const activity = {
  ...common,
  start: { type: "string", description: "HH:mm, 24 hour" },
  end: { type: "string", description: "HH:mm, same day" },
  location: { type: "string" }, cost: money, notes: { type: "string" },
};
const expense = {
  ...common, amount: money, category: { type: "string", enum: categories },
  payer: { type: "string", description: "Name as supplied or SELF" },
  participants: { type: "array", items: { type: "string" },
    description: "Names as supplied, SELF for the speaker. Use [EVERYONE] only for explicit whole group splits." },
  method: { type: "string", enum: ["Equal", "Exact", "Percentage"] },
  values: { type: "array", items: { type: "string" },
    description: "In participants order, plain decimal strings in rupees or percent units (60, not 0.6). Empty for Equal." },
  exclude: { type: "array", items: { type: "string" },
    description: "Only for Equal with [EVERYONE]. Names to leave out, otherwise empty." },
};

const booking = {
  title: common.title, ref: { type: "string", description: "User supplied booking reference" },
  type: { type: "string", enum: ["Hotel", "Flight", "Train", "Car", "Experience", "Other"] },
  status: { type: "string", enum: ["Confirmed", "Pending", "Canceled"] },
  start: { type: "string", description: "Local YYYY-MM-DDTHH:mm" },
  end: { type: "string", description: "Local YYYY-MM-DDTHH:mm" },
  notes: { type: "string" },
};
export const actionTools = [
  { name: "preview_edit", description: "Preview one change to an existing trip record.",
    parametersJsonSchema: { type: "object", properties: {
      field: { type: "string", enum: ["activityTime", "expenseAmount", "bookingStatus", "taskAssignee"] },
      title: { type: "string", description: "Original title or identifying words from the user. For a hotel booking without a title use Hotel." },
      date: { type: "string", description: "Existing record date YYYY-MM-DD only if explicitly specified. Otherwise omit." },
      value: { type: "string", description: "New start HH:mm retaining duration, new INR amount in digits, Confirmed/Pending/Canceled, or assignee name/SELF/UNASSIGNED." },
    }, required: ["title", "field", "value"] } },
  { name: "preview_booking", description: "Record an existing reservation, never book anything.",
    parametersJsonSchema: { type: "object", properties: booking, required: Object.keys(booking) } },
  { name: "preview_checklist", description: "Draft a trip checklist with up to 40 items.",
    parametersJsonSchema: { type: "object", properties: { title: common.title,
      items: { type: "array", items: { type: "string" } },
      assignees: { type: "array", items: { type: "string" },
        description: "One name per item in the same order. Use SELF for the requester, empty string if unspecified. Never invent assignees." }
    }, required: ["title", "items"] } },
  { name: "preview_poll", description: "Draft a poll with 2 to 10 unique choices.",
    parametersJsonSchema: { type: "object", properties: { question: { type: "string" },
      options: { type: "array", items: { type: "string" } } }, required: ["question", "options"] } },
  { name: "preview_activity", description: "Prepare one activity for manual review.",
    parametersJsonSchema: { type: "object", properties: activity, required: Object.keys(activity) } },
  { name: "preview_expense", description: "Prepare one equal, exact or percentage expense split for review.",
    parametersJsonSchema: { type: "object", properties: expense, required: Object.keys(expense) } },
];
