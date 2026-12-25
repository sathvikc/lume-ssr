// Experiment only: this classic script runs immediately after a complete chunk.
(() => {
    const script = document.currentScript;
    const template = script?.previousElementSibling;
    const id = template?.getAttribute('data-lume-chunk');
    if (template?.localName !== 'template' || id === null || !/^(0|[1-9][0-9]*)$/.test(id)) return;
    const targets = document.querySelectorAll('div[data-lume-boundary="' + id + '"]');
    if (targets.length === 1) targets[0].replaceWith(template.content);
    template.remove();
})();
