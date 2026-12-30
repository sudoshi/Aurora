import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AxiosError, AxiosHeaders, type AxiosResponse } from "axios";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse } from "msw";
import { fail, route } from "@/test/api";
import { createMockUser } from "@/test/factories";
import { renderWithProviders, resetStores } from "@/test/utils";
import apiClient from "@/lib/api-client";
import { useAuthStore } from "@/stores/authStore";
import { AccountSecurityTab } from "../components/AccountSecurityTab";
import { AppearanceTab } from "../components/AppearanceTab";
import { AvatarUpload } from "../components/AvatarUpload";
import { ProfileTab } from "../components/ProfileTab";

const person = createMockUser({ id: 4, name: "Ines Tolland", email: "ines@synthetic.test", roles: ["fellow", "observer"] });

beforeEach(() => useAuthStore.setState({ user: person, token: "old", isAuthenticated: true }));
afterEach(() => resetStores());

describe("Change password", () => {
  const fill = async (user: ReturnType<typeof userEvent.setup>, current: string, next: string, again: string) => {
    await user.type(screen.getByLabelText("Current password"), current);
    await user.type(screen.getByLabelText("New password"), next);
    await user.type(screen.getByLabelText("New password again"), again);
  };

  it("needs eight characters typed the same way twice", async () => {
    const user = userEvent.setup();
    renderWithProviders(<AccountSecurityTab />);
    expect(screen.getByText("fellow, observer")).toBeInTheDocument();
    const button = screen.getByRole("button", { name: "Change password" });
    await fill(user, "Old1", "Short1x", "Short1x");
    expect(button).toBeDisabled();
    await user.type(screen.getByLabelText("New password"), "y");
    expect(screen.getByRole("alert")).toHaveTextContent("The two new passwords differ.");
    expect(button).toBeDisabled();
    await user.type(screen.getByLabelText("New password again"), "y");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(button).toBeEnabled();
  });

  it("replaces the revoked token with the new one and empties the form", async () => {
    const user = userEvent.setup();
    const posts = route("post", "/api/auth/change-password", () => HttpResponse.json({ message: "Password changed successfully.", access_token: "new", user: { ...person, must_change_password: false } }));
    renderWithProviders(<AccountSecurityTab />);
    await fill(user, "Old1", "Better2x", "Better2x");
    await user.click(screen.getByRole("button", { name: "Change password" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Other sessions were signed out.");
    expect(posts[0].body).toEqual({ current_password: "Old1", password: "Better2x", password_confirmation: "Better2x" });
    expect(useAuthStore.getState().token).toBe("new");
    expect(screen.getByLabelText("New password")).toHaveValue("");
  });

  it("repeats the server's reason and keeps the session", async () => {
    const user = userEvent.setup();
    route("post", "/api/auth/change-password", () => fail(422, "Current password is incorrect."));
    renderWithProviders(<AccountSecurityTab />);
    await fill(user, "Wrong", "Better2x", "Better2x");
    await user.click(screen.getByRole("button", { name: "Change password" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Current password is incorrect.");
    expect(useAuthStore.getState().token).toBe("old");
    expect(screen.getByLabelText("Current password")).toHaveValue("Wrong");
  });
});

/** jsdom cannot send FormData through msw, so uploads are answered at the client. */
const answer = (status: number, data: unknown): AxiosResponse => ({ status, data, statusText: "", headers: {}, config: { headers: new AxiosHeaders() } });

describe("Profile photo", () => {
  afterEach(() => vi.restoreAllMocks());

  const pick = (file: File) => fireEvent.change(screen.getByLabelText("Upload profile photo"), { target: { files: [file] } });

  it("refuses a photo over 5 MB without sending it", () => {
    const post = vi.spyOn(apiClient, "post");
    renderWithProviders(<AvatarUpload />);
    const file = new File(["x"], "me.png", { type: "image/png" });
    Object.defineProperty(file, "size", { value: 5 * 1024 * 1024 + 1 });
    pick(file);
    expect(screen.getByRole("alert")).toHaveTextContent("The photo must be under 5 MB.");
    expect(post).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Remove" })).not.toBeInTheDocument();
  });

  it("shows the uploaded photo, and the initial again once removed", async () => {
    const user = userEvent.setup();
    const post = vi.spyOn(apiClient, "post").mockResolvedValue(answer(200, { message: "Photo updated.", avatar: "avatars/4.png" }));
    route("delete", "/api/user/avatar", (_, count) => (count === 1 ? fail(500) : HttpResponse.json({ message: "Photo removed." })));
    renderWithProviders(<AvatarUpload />);
    expect(screen.getByText("I")).toBeInTheDocument();
    pick(new File(["x"], "me.png", { type: "image/png" }));
    expect(await screen.findByRole("img", { name: "Photo of Ines Tolland" })).toHaveAttribute("src", "/storage/avatars/4.png");
    const [url, form] = post.mock.calls[0];
    expect(url).toBe("/user/avatar");
    expect(((form as FormData).get("avatar") as File).name).toBe("me.png");
    await user.click(screen.getByRole("button", { name: "Remove" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("The photo was not removed. Try again.");
    await user.click(screen.getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(screen.queryByRole("img")).not.toBeInTheDocument());
    expect(useAuthStore.getState().user?.avatar).toBeNull();
  });

  it("explains a rejected file", async () => {
    const body = { message: "The avatar must be an image.", errors: { avatar: ["The avatar must be an image."] } };
    vi.spyOn(apiClient, "post").mockRejectedValue(new AxiosError("Rejected", "ERR_BAD_REQUEST", undefined, undefined, answer(422, body)));
    renderWithProviders(<AvatarUpload />);
    pick(new File(["x"], "me.png", { type: "image/png" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("The avatar must be an image.");
  });
});

describe("Profile and appearance", () => {
  it("sends emptied fields as null and updates the signed-in user", async () => {
    const user = userEvent.setup();
    const puts = route("put", "/api/user/profile", ({ body }) => HttpResponse.json({ message: "Profile saved.", user: { ...person, ...(body as object) } }));
    renderWithProviders(<ProfileTab />);
    await user.clear(screen.getByLabelText("Department"));
    await user.type(screen.getByLabelText("Bio"), "Thoracic");
    expect(screen.getByText(/1992 characters left/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save profile" }));
    expect(await screen.findByText("Saved")).toBeInTheDocument();
    expect(puts[0].body).toEqual({ name: "Ines Tolland", phone_number: null, job_title: "Physician", department: null, organization: "Test Hospital", bio: "Thoracic" });
    expect(useAuthStore.getState().user?.bio).toBe("Thoracic");
    await user.clear(screen.getByLabelText("Name"));
    expect(screen.queryByText("Saved")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save profile" })).toBeDisabled();
  });

  it("applies the chosen theme at once and remembers it", async () => {
    const user = userEvent.setup();
    const { unmount } = renderWithProviders(<AppearanceTab />);
    expect(screen.getByRole("radio", { name: /Night/ })).toBeChecked();
    await user.click(screen.getByRole("radio", { name: /Day/ }));
    expect(document.documentElement.dataset.theme).toBe("day");
    unmount();
    renderWithProviders(<AppearanceTab />);
    expect(screen.getByRole("radio", { name: /Day/ })).toBeChecked();
    delete document.documentElement.dataset.theme;
  });
});
