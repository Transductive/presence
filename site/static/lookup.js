// Recorded from BloomFilter.forStrings(5, 0.05) using the default UTF-8 strategy.
// Keep the full hashing implementation in the Java library and playground.
(() => {
    const demo = document.querySelector('.lookup');
    const keys = demo.querySelectorAll('button');
    const probes = demo.querySelector('.probes');
    const bits = demo.querySelector('.bits');
    const inserted = {
        alice: [10, 13, 16, 19],
        cara: [22, 23, 24, 25],
        dave: [2, 4, 6, 8],
        erin: [20, 23, 26, 29],
        frank: [2, 7, 12, 29],
    };
    const positions = { ...inserted, bob: [5, 13, 21, 29], tina: [4, 10, 23, 29] };
    const set = new Set(Object.values(inserted).flat());
    const cells = Array.from({ length: 32 }, (_, index) => {
        const cell = document.createElement('span');
        cell.dataset.index = index;
        cell.textContent = set.has(index) ? '1' : '0';
        if (set.has(index)) cell.className = 'set';
        bits.append(cell);
        return cell;
    });

    let selected = demo.querySelector('[aria-pressed="true"]');
    function draw() {
        const frame = probes.getBoundingClientRect();
        const button = selected.getBoundingClientRect();
        const start = button.left + button.width / 2 - frame.left;
        probes.replaceChildren();
        for (const index of positions[selected.value]) {
            const cell = cells[index].getBoundingClientRect();
            const end = cell.left + cell.width / 2 - frame.left;
            const path = document.createElementNS(probes.namespaceURI, 'path');
            path.setAttribute('d', `M${start},0 C${start},32 ${end},32 ${end},64`);
            if (!set.has(index)) path.classList.add('miss');
            probes.append(path);
        }
    }

    function lookup(button) {
        selected.setAttribute('aria-pressed', 'false');
        selected = button;
        selected.setAttribute('aria-pressed', 'true');
        const key = selected.value;
        const hits = positions[key];
        cells.forEach((cell, i) => cell.classList.toggle('checked', hits.includes(i)));
        const missing = hits.filter(i => !set.has(i));
        const result = demo.querySelector('.answer');
        result.querySelector('strong').textContent = missing.length ? 'Definitely absent' : 'Possibly present';
        result.querySelector('span').textContent = missing.length
            ? `Bits ${missing.join(' and ')} are clear. Skip the lookup for ${key}.`
            : key in inserted
                ? `All four bits are set. We added ${key}, but a match alone can’t prove it.`
                : `A false positive. We never added ${key}, but other keys set all four bits.`;
        draw();
    }

    keys.forEach(button => button.addEventListener('click', () => lookup(button)));
    demo.hidden = false;
    lookup(selected);
    new ResizeObserver(draw).observe(bits);
})();
