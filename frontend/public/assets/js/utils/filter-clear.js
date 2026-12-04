export function addFilterClearButton(select, wrapperClass, label) {
  const wrapper = document.createElement("div");
  wrapper.className = `filter-select-control ${wrapperClass}`;
  select.before(wrapper);
  wrapper.append(select);

  const button = document.createElement("button");
  button.type = "button";
  button.className = "filter-select-clear";
  button.dataset.clearFilter = select.id;
  button.setAttribute("aria-label", `Xóa ${label}`);
  button.textContent = "×";
  button.hidden = true;
  wrapper.append(button);
}

export function bindFilterClearButtons(root = document) {
  root.querySelectorAll("[data-clear-filter]").forEach((button) => {
    const control = root.getElementById(button.dataset.clearFilter);
    if (!control) throw new Error(`Missing filter control: ${button.dataset.clearFilter}`);
    const eventName = control.matches("input") && control.type !== "date" ? "input" : "change";
    const defaultValue = control.dataset.defaultValue ?? "";
    const updateVisibility = () => {
      button.hidden = control.value === defaultValue;
      button.parentElement.classList.toggle("has-clear", !button.hidden);
    };
    control.addEventListener(eventName, updateVisibility);
    button.addEventListener("click", () => {
      control.value = defaultValue;
      control.dispatchEvent(new Event(eventName, { bubbles: true }));
    });
    updateVisibility();
  });
}
