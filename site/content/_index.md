+++
title = "Presence"
description = "Fixed and scalable Bloom filters for Java 21, by Transductive."
+++

```java
import io.transductive.presence.bloom.BloomFilter;

var members = BloomFilter.forStrings(10_000, 0.01);
members.put("alice");

members.mightContain("alice"); // true, possibly present
members.mightContain("bob");   // false, definitely absent
```
