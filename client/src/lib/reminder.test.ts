import { expect, it } from "vitest";
import { reminderLinks, reminderText } from "./reminder";

const row = {
  group_member_id: "1",
  full_name: "Grace Wanjiru",
  phone: "254722111222",
  expected_cents: 600000,
  paid_cents: 400000,
  arrears_cents: 200000,
};

it("says what is left, and what to do if it is paid", () => {
  const text = reminderText(row, "Umoja Chama", "KES", "2027-01-01");
  expect(text).toContain("Hi Grace, a reminder from Umoja Chama. By 1 Jan 2027");
  expect(text).toMatch(/6,000\.00\. You have paid .*4,000\.00, so .*2,000\.00 is left/);
  expect(text).not.toContain("\u00a0");
});

it("opens the chat of that member with the text in it", () => {
  const links = reminderLinks("0722 111 222", "Hi & bye?");
  expect(links?.whatsapp).toBe("https://wa.me/254722111222?text=Hi%20%26%20bye%3F");
  expect(links?.sms).toBe("sms:+254722111222?body=Hi%20%26%20bye%3F");
});

it("has no link without a whole Kenyan number", () => {
  for (const phone of [null, "", "2547***222", "12345"]) expect(reminderLinks(phone, "Hi")).toBeNull();
});
