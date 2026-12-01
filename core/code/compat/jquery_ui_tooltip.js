/* global IITC */

/**
 * @file `$(element).tooltip(…)` of jQuery UI, made on top of {@link IITC.popover}, so the tooltips of plugins written
 * for jQuery UI open as popovers of IITC
 */

/**
 * Keeps the `$.fn.tooltip` calls of plugins working. Options other than `content`, `tooltipClass` and `disabled`
 * are ignored. A `content` function gets the element as `this`, and returns the HTML or hands it to its callback.
 *
 * @alias IITC.popover~tooltip
 * @private
 * @deprecated use {@link IITC.popover}
 * @param {Object|string} [arg] - Options, or the name of a method
 * @returns {jQuery} The same jQuery collection
 */
$.fn.tooltip = function (arg) {
  const popover = IITC.popover;
  return this.each((index, element) => {
    if (typeof arg === 'string') {
      // after the delay, as plugins call it from their own mouseenter
      if (arg === 'open') popover._showSoon(element);
      else if (arg === 'close') popover.close(element);
      else if (arg === 'destroy') popover.unbind(element);
      else if (arg === 'enable') popover.bind(element, { disabled: false });
      else if (arg === 'disable') popover.bind(element, { disabled: true });
      return;
    }
    const { content, tooltipClass, disabled } = arg ?? {};
    const options = {};
    if (typeof content === 'function') options.html = (target) => content.call(target, (html) => popover._answer(target, html));
    else if (content !== undefined) options.html = content;
    if (tooltipClass !== undefined) options.className = tooltipClass;
    if (disabled !== undefined) options.disabled = disabled;
    popover.bind(element, options);
  });
};
