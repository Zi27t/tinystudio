// الثيم ينطبق قبل أول رسم حتى ما يومض: أسود، رصاصي، أبيض
document.documentElement.dataset.theme = localStorage.getItem('ts5-theme') || 'gray';
